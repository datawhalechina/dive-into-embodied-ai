import {translate} from '@docusaurus/Translate';
import type {ControllerName, ExperimentName, NavStatus} from './simulation';

export function mpcNavPlaygroundText() {
  return {
    eyebrow: translate({
      id: 'mpcNav.eyebrow',
      message: '交互式滚动时域规划演示台 · 纯 TypeScript 确定性镜像',
    }),
    title: translate({
      id: 'mpcNav.title',
      message: '滚动时域 MPC / MPPI 独轮车避障与局部极小脱困演示台',
    }),
    disclaimer: translate({
      id: 'mpcNav.disclaimer',
      message:
        '教学简化与安全边界声明：本演示台在浏览器内 1:1 镜像纯 Python 2D 运动学沙盒（零外部依赖、固定种子 MT19937），仅用于直观理解滚动时域、Boltzmann 温度 λ、双峰回退与硬约束投影；绝不能替代 Nav2 MPPIController、Pinocchio / Crocoddyl 全身动力学求解、完整接触仿真、认证安全 PLC 或硬件急停 / STO 回路。',
    }),
    controlsRegionLabel: translate({
      id: 'mpcNav.controlsRegionLabel',
      message: 'MPC / MPPI 场景预设、控制器、超参与回放控制',
    }),
    presetsLabel: translate({
      id: 'mpcNav.presetsLabel',
      message: '4 组确定性教学场景',
    }),
    resetPreset: translate({
      id: 'mpcNav.resetPreset',
      message: '重置当前场景',
    }),
    presets: {
      nominal_track: translate({
        id: 'mpcNav.preset.nominalTrack',
        message: '常规换道 nominal_track',
      }),
      dynamic_obstacle: translate({
        id: 'mpcNav.preset.dynamicObstacle',
        message: '动态横穿 dynamic_obstacle',
      }),
      short_horizon_trap: translate({
        id: 'mpcNav.preset.shortHorizonTrap',
        message: '凹形陷阱 short_horizon_trap',
      }),
      dead_end_stop: translate({
        id: 'mpcNav.preset.deadEndStop',
        message: '封闭死胡同 dead_end_stop',
      }),
    } satisfies Record<ExperimentName, string>,
    presetHints: {
      nominal_track: translate({
        id: 'mpcNav.presetHint.nominalTrack',
        message:
          '折线换道与两根错位静态立柱：可拖动温度系数 λ（0.15–20.0）验证有效样本数 ESS 严格单调递增，以及角速度平滑度先降后升的 U 形权衡。',
      }),
      dynamic_obstacle: translate({
        id: 'mpcNav.presetHint.dynamicObstacle',
        message:
          '直走廊被匀速圆形障碍横穿：MPPI / CEM 沿未来 1..H 步展开预测包络提前绕行（净距 ≥ 0.426 m），而短视 Greedy 被逼近至 0.211 m 且多耗 35 步。',
      }),
      short_horizon_trap: translate({
        id: 'mpcNav.presetHint.shortHorizonTrap',
        message:
          '正前方凹形 U 状屏障：Greedy 与短时域 MPPI（H ≤ 22）均陷入局部极小停滞；H = 28 越过翼尖成功绕出，并在 Step 19 触发 1 次双峰均值碰撞保护回退。',
      }),
      dead_end_stop: translate({
        id: 'mpcNav.presetHint.deadEndStop',
        message:
          '起始点四周被重叠圆障碍彻底合围：三种控制器均保持零碰撞，在确认无安全进展后沿加速度斜坡平滑刹停至 (0.0, 0.0) 并上报 SAFE_STOP_NO_CORRIDOR。',
      }),
    } satisfies Record<ExperimentName, string>,
    controllersLabel: translate({
      id: 'mpcNav.controllersLabel',
      message: '主控算法',
    }),
    controllers: {
      mppi: translate({
        id: 'mpcNav.controller.mppi',
        message: 'MPPI 软最小化',
      }),
      cem: translate({
        id: 'mpcNav.controller.cem',
        message: 'CEM 精英保底',
      }),
      greedy: translate({
        id: 'mpcNav.controller.greedy',
        message: 'Greedy 短视基线',
      }),
    } satisfies Record<ControllerName, string>,
    overlayGreedyLabel: translate({
      id: 'mpcNav.overlayGreedyLabel',
      message: '叠加短视 Greedy 轨迹对照',
    }),
    paramsTitle: translate({
      id: 'mpcNav.paramsTitle',
      message: '规划时域与采样超参',
    }),
    horizonLabel: translate({
      id: 'mpcNav.param.horizonLabel',
      message: '规划时域 H（预测 {sec} s）',
    }),
    horizonValueFmt: translate({
      id: 'mpcNav.param.horizonValueFmt',
      message: 'H = {h}',
    }),
    horizonGreedyNote: translate({
      id: 'mpcNav.param.horizonGreedyNote',
      message: '短视 Greedy 基线按源码规则将内部前瞻硬上限钳位为 min(H, 4) = {eff} 步。',
    }),
    temperatureLabel: translate({
      id: 'mpcNav.param.temperatureLabel',
      message: 'Boltzmann 温度系数 λ（MPPI）',
    }),
    temperatureValueFmt: translate({
      id: 'mpcNav.param.temperatureValueFmt',
      message: 'λ = {val}',
    }),
    temperatureInactiveHint: translate({
      id: 'mpcNav.param.temperatureInactiveHint',
      message: '当前主控为 {ctrl}，λ 仍实时更新下方三控制器对照表中的 MPPI 行。',
    }),
    obsSpeedLabel: translate({
      id: 'mpcNav.param.obsSpeedLabel',
      message: '动态障碍横穿速度 v_obs',
    }),
    obsSpeedValueFmt: translate({
      id: 'mpcNav.param.obsSpeedValueFmt',
      message: '{val} m/s',
    }),
    obsSpeedStaticHint: translate({
      id: 'mpcNav.param.obsSpeedStaticHint',
      message: '仅在 dynamic_obstacle 场景存在匀速横穿障碍（当前场景障碍静止）。',
    }),
    quickAblationsLabel: translate({
      id: 'mpcNav.quickAblationsLabel',
      message: '一键复现消融对照',
    }),
    quickTrapShort: translate({
      id: 'mpcNav.quick.trapShort',
      message: '陷阱 H=14（卡死）',
    }),
    quickTrapLong: translate({
      id: 'mpcNav.quick.trapLong',
      message: '陷阱 H=28（脱困+双峰）',
    }),
    quickTempLow: translate({
      id: 'mpcNav.quick.tempLow',
      message: '换道 λ=0.15（激进）',
    }),
    quickTempSweet: translate({
      id: 'mpcNav.quick.tempSweet',
      message: '换道 λ=5.0（平滑甜点）',
    }),
    quickDynZero: translate({
      id: 'mpcNav.quick.dynZero',
      message: '动态 v_obs=0.00',
    }),
    quickDynCross: translate({
      id: 'mpcNav.quick.dynCross',
      message: '动态 v_obs=0.32（正交交汇）',
    }),
    playLabel: translate({
      id: 'mpcNav.transport.play',
      message: '播放',
    }),
    pauseLabel: translate({
      id: 'mpcNav.transport.pause',
      message: '暂停',
    }),
    stepBackLabel: translate({
      id: 'mpcNav.transport.stepBack',
      message: '上一拍',
    }),
    stepForwardLabel: translate({
      id: 'mpcNav.transport.stepForward',
      message: '下一拍',
    }),
    timelineLabel: translate({
      id: 'mpcNav.transport.timelineLabel',
      message: '闭环时间轴',
    }),
    timelineReadoutFmt: translate({
      id: 'mpcNav.transport.timelineReadoutFmt',
      message: 'Step {step} / {total} · t = {t} s',
    }),
    jumpBimodalFmt: translate({
      id: 'mpcNav.transport.jumpBimodalFmt',
      message: '跳至双峰回退（Step {step}）',
    }),
    jumpMinClearFmt: translate({
      id: 'mpcNav.transport.jumpMinClearFmt',
      message: '跳至最小净距（Step {step}）',
    }),
    jumpEndLabel: translate({
      id: 'mpcNav.transport.jumpEnd',
      message: '跳至终态',
    }),
    probeNanBtn: translate({
      id: 'mpcNav.probe.nanBtn',
      message: 'NaN 输入探针',
    }),
    probeBlanketBtn: translate({
      id: 'mpcNav.probe.blanketBtn',
      message: '瞬时封死探针',
    }),
    probeClearBtn: translate({
      id: 'mpcNav.probe.clearBtn',
      message: '退出安全探针',
    }),
    probeNanBanner: translate({
      id: 'mpcNav.probe.nanBanner',
      message:
        '已实测注入 x = NaN 非有限状态：控制器立即 fail-closed 拒收，返回状态 FAIL_CLOSED_INVALID_INPUT 与零速度控制 (v = {v} m/s, ω = {w} rad/s)。',
    }),
    probeBlanketBanner: translate({
      id: 'mpcNav.probe.blanketBanner',
      message:
        '已实测从巡航态 (v = {v0} m/s, ω = {w0} rad/s) 瞬时注入零通道合围障碍：全部采样不可行，控制器触发 SAFE_STOP_NO_CORRIDOR 并按加速度斜坡投影输出平滑制动 (v = {v1} m/s, ω = {w1} rad/s)。',
    }),
    statusBadges: {
      GOAL_REACHED: translate({
        id: 'mpcNav.status.goalReached',
        message: 'GOAL_REACHED',
      }),
      TRACKING: translate({
        id: 'mpcNav.status.tracking',
        message: 'TRACKING',
      }),
      AVOIDING: translate({
        id: 'mpcNav.status.avoiding',
        message: 'AVOIDING',
      }),
      SAFE_STOP_NO_CORRIDOR: translate({
        id: 'mpcNav.status.safeStopNoCorridor',
        message: 'SAFE_STOP_NO_CORRIDOR',
      }),
      STALLED_LOCAL_MIN: translate({
        id: 'mpcNav.status.stalledLocalMin',
        message: 'STALLED_LOCAL_MIN',
      }),
      FAIL_CLOSED_INVALID_INPUT: translate({
        id: 'mpcNav.status.failClosedInvalidInput',
        message: 'FAIL_CLOSED_INVALID_INPUT',
      }),
      MAX_STEPS: translate({
        id: 'mpcNav.status.maxSteps',
        message: 'MAX_STEPS',
      }),
    } satisfies Record<NavStatus, string>,
    badgeBimodalActive: translate({
      id: 'mpcNav.badge.bimodalActive',
      message: 'BIMODAL FALLBACK',
    }),
    badgeBimodalCountFmt: translate({
      id: 'mpcNav.badge.bimodalCountFmt',
      message: '双峰回退 ×{count}',
    }),
    badgeLimitsOk: translate({
      id: 'mpcNav.badge.limitsOk',
      message: 'LIMITS OK',
    }),
    badgeLimitsViolated: translate({
      id: 'mpcNav.badge.limitsViolated',
      message: 'LIMITS VIOLATED',
    }),
    // SVG #1: 2D Kinematic Planning Canvas
    canvasTitle: translate({
      id: 'mpcNav.canvas.title',
      message: '2D 独轮车滚动时域规划与障碍避让画布',
    }),
    canvasAriaLabel: translate({
      id: 'mpcNav.canvas.ariaLabel',
      message:
        '2D 运动学规划画布：显示参考路径、静态与动态圆形障碍及膨胀环、动态障碍时间展开预测包络、候选预测轨迹束、双峰均值碰撞虚线、最优滚出轨迹、历史轨迹与独轮车载体。',
    }),
    canvasStepTagFmt: translate({
      id: 'mpcNav.canvas.stepTagFmt',
      message: 'H={h} · 可行 {feas}/{total}',
    }),
    pillStart: translate({
      id: 'mpcNav.canvas.pillStart',
      message: '起点',
    }),
    pillGoal: translate({
      id: 'mpcNav.canvas.pillGoal',
      message: '目标区',
    }),
    pillBimodal: translate({
      id: 'mpcNav.canvas.pillBimodal',
      message: '双峰均值撞障→回退',
    }),
    pillDynPred: translate({
      id: 'mpcNav.canvas.pillDynPred',
      message: '动态预测 1..H',
    }),
    pillSafeStop: translate({
      id: 'mpcNav.canvas.pillSafeStop',
      message: '安全停机 (0,0)',
    }),
    pillStalled: translate({
      id: 'mpcNav.canvas.pillStalled',
      message: '局部极小停滞',
    }),
    legendRef: translate({
      id: 'mpcNav.legend.ref',
      message: '参考路径',
    }),
    legendHistory: translate({
      id: 'mpcNav.legend.history',
      message: '已执行轨迹',
    }),
    legendBest: translate({
      id: 'mpcNav.legend.best',
      message: '最优前瞻滚出',
    }),
    legendFeasible: translate({
      id: 'mpcNav.legend.feasible',
      message: '可行采样束（权重越深越高）',
    }),
    legendCollision: translate({
      id: 'mpcNav.legend.collision',
      message: '撞障剔除样本',
    }),
    legendBimodal: translate({
      id: 'mpcNav.legend.bimodal',
      message: '双峰均值撞障虚线',
    }),
    legendGreedy: translate({
      id: 'mpcNav.legend.greedy',
      message: '短视 Greedy 对照轨迹',
    }),
    legendInflation: translate({
      id: 'mpcNav.legend.inflation',
      message: '圆盘碰撞环 (r_o+r_r) / 软斥力环 (+d_safe)',
    }),
    legendDynEnvelope: translate({
      id: 'mpcNav.legend.dynEnvelope',
      message: '动态障碍 1..H 步预测包络',
    }),
    canvasFootnoteFmt: translate({
      id: 'mpcNav.canvas.footnoteFmt',
      message:
        '位姿 (x={x} m, y={y} m, θ={theta} rad) · 距终点 {goalDist} m · 净距 {clear} m · 横向误差 CTE {cte} m',
    }),
    // SVG #2: Actuator Limits & Slew Rate Gauge
    gaugeTitle: translate({
      id: 'mpcNav.gauge.title',
      message: '执行器硬约束投影与加速度斜坡窗仪表',
    }),
    gaugeAriaLabel: translate({
      id: 'mpcNav.gauge.ariaLabel',
      message:
        '执行器限幅仪表：展示当前拍线速度 v 与角速度 ω 在速度盒与允许加速度斜坡窗内的位置，以及线/角加速度利用率。',
    }),
    gaugeLinearVel: translate({
      id: 'mpcNav.gauge.linearVel',
      message: '线速度 v',
    }),
    gaugeAngularVel: translate({
      id: 'mpcNav.gauge.angularVel',
      message: '角速度 ω',
    }),
    gaugeLinearAcc: translate({
      id: 'mpcNav.gauge.linearAcc',
      message: '线加速度 |a_lin|',
    }),
    gaugeAngularAcc: translate({
      id: 'mpcNav.gauge.angularAcc',
      message: '角加速度 |a_ang|',
    }),
    gaugeSlewLegend: translate({
      id: 'mpcNav.gauge.slewLegend',
      message: '高亮区 = 当前拍允许加速度斜坡窗 [u_{k-1} ± a_max·Δt]',
    }),
    gaugePrevLegend: translate({
      id: 'mpcNav.gauge.prevLegend',
      message: '空心竖线 = 上一拍 u_{k-1}',
    }),
    gaugeCurLegend: translate({
      id: 'mpcNav.gauge.curLegend',
      message: '实心游标 = 投影后执行 u_k',
    }),
    gaugeFootnoteFmt: translate({
      id: 'mpcNav.gauge.footnoteFmt',
      message:
        'v = {v} m/s (盒 [{vMin}, {vMax}]) · ω = {w} rad/s (盒 [±{wMax}]) · 差速轮速 v_L = {vl} / v_R = {vr} m/s',
    }),
    // Live Telemetry Cards
    metricClearanceTitle: translate({
      id: 'mpcNav.metric.clearanceTitle',
      message: '当前最小净距 c_k',
    }),
    metricClearanceSubFmt: translate({
      id: 'mpcNav.metric.clearanceSubFmt',
      message: '安全裕度 d_safe = {margin} m · 全程最小 {minAll} m',
    }),
    metricEssTitle: translate({
      id: 'mpcNav.metric.essTitle',
      message: '有效样本数 ESS / 可行率',
    }),
    metricEssSubFmt: translate({
      id: 'mpcNav.metric.essSubFmt',
      message: '可行 {feas} / {total} 条 · 全程均值 {meanEss}',
    }),
    metricCteTitle: translate({
      id: 'mpcNav.metric.cteTitle',
      message: '横向误差 CTE / 距终点',
    }),
    metricCteSubFmt: translate({
      id: 'mpcNav.metric.cteSubFmt',
      message: '距终点 {goal} m · 累计路径 {path} m',
    }),
    metricWheelTitle: translate({
      id: 'mpcNav.metric.wheelTitle',
      message: '差速左右轮速 (L = {wb} m)',
    }),
    metricWheelSubFmt: translate({
      id: 'mpcNav.metric.wheelSubFmt',
      message: 'a_lin = {alin} m/s² · a_ang = {aang} rad/s²',
    }),
    // Comparison table
    compTitle: translate({
      id: 'mpcNav.comp.title',
      message: '同场景三控制器实时对照表（点击行切换主控）',
    }),
    compColCtrl: translate({
      id: 'mpcNav.comp.colCtrl',
      message: '控制器',
    }),
    compColH: translate({
      id: 'mpcNav.comp.colH',
      message: '有效 H',
    }),
    compColStatus: translate({
      id: 'mpcNav.comp.colStatus',
      message: '终止状态',
    }),
    compColSteps: translate({
      id: 'mpcNav.comp.colSteps',
      message: '步数',
    }),
    compColPath: translate({
      id: 'mpcNav.comp.colPath',
      message: '路径 (m)',
    }),
    compColMinClr: translate({
      id: 'mpcNav.comp.colMinClr',
      message: '最小净距 (m)',
    }),
    compColMeanCte: translate({
      id: 'mpcNav.comp.colMeanCte',
      message: '均 CTE (m)',
    }),
    compColEss: translate({
      id: 'mpcNav.comp.colEss',
      message: '均 ESS',
    }),
    compColBimodal: translate({
      id: 'mpcNav.comp.colBimodal',
      message: '双峰回退',
    }),
    compColLimits: translate({
      id: 'mpcNav.comp.colLimits',
      message: '硬约束',
    }),
    compLimitsPass: translate({
      id: 'mpcNav.comp.limitsPass',
      message: '通过',
    }),
    compLimitsFail: translate({
      id: 'mpcNav.comp.limitsFail',
      message: '越界',
    }),
    compActiveTag: translate({
      id: 'mpcNav.comp.activeTag',
      message: '当前',
    }),
    // Value templates (units strictly outside fmtNum to prevent duplicate symbols)
    metersFmt: translate({
      id: 'mpcNav.fmt.meters',
      message: '{val} m',
    }),
    pctFmt: translate({
      id: 'mpcNav.fmt.pct',
      message: '{val}%',
    }),
    mpsFmt: translate({
      id: 'mpcNav.fmt.mps',
      message: '{val} m/s',
    }),
    rpsFmt: translate({
      id: 'mpcNav.fmt.rps',
      message: '{val} rad/s',
    }),
    wheelPairFmt: translate({
      id: 'mpcNav.fmt.wheelPair',
      message: '{vl} / {vr} m/s',
    }),
  };
}
