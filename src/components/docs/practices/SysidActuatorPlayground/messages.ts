import {translate} from '@docusaurus/Translate';
import type {ExperimentName, SysIdErrorCode, SysIdWarningCode} from './simulation';

export function sysidPlaygroundText() {
  return {
    eyebrow: translate({
      id: 'sysidPlayground.eyebrow',
      message: '交互式执行器系统辨识演示台 · 纯 TypeScript 1:1 镜像 Python 标准库内核',
    }),
    title: translate({
      id: 'sysidPlayground.title',
      message: 'QDD 执行器系统辨识（SysID）岭回归与延迟标定演示台',
    }),
    disclaimer: translate({
      id: 'sysidPlayground.disclaimer',
      message:
        '教学免责声明：全部预设物理参数（J = 0.032 kg·m²、b = 0.18–0.22、τ_c = 0.35–0.72 N·m、τ_max、噪声标准差）均为理想化合成教学值，非测功台架实测数据；纯浏览器 1-DoF 代理不可替代多刚体耦合辨识、台架标定或硬件急停 / STO 安全验收。',
    }),
    presetsRegionLabel: translate({
      id: 'sysidPlayground.presetsRegionLabel',
      message: 'SysID 实验预设与重置',
    }),
    presetsLabel: translate({
      id: 'sysidPlayground.presetsLabel',
      message: '4 组标准诊断实验',
    }),
    resetPreset: translate({
      id: 'sysidPlayground.resetPreset',
      message: '重置当前预设',
    }),
    presets: {
      nominal_id: translate({
        id: 'sysidPlayground.preset.nominalId',
        message: '标称辨识 nominal_id',
      }),
      delay_mismatch: translate({
        id: 'sysidPlayground.preset.delayMismatch',
        message: '延迟错配 delay_mismatch',
      }),
      friction_saturation: translate({
        id: 'sysidPlayground.preset.frictionSaturation',
        message: '摩擦饱和 friction_saturation',
      }),
      excitation_poor: translate({
        id: 'sysidPlayground.preset.excitationPoor',
        message: '欠激励共线 excitation_poor',
      }),
    } satisfies Record<ExperimentName, string>,
    presetHints: {
      nominal_id: translate({
        id: 'sysidPlayground.presetHint.nominalId',
        message:
          '充分 4 频正弦激励、无转矩饱和、真值延迟 d = 2 拍（10 ms）。ZOH 中点对齐后 (J, b, τ_c) 相对误差 < 1.4%，条件数 κ = 3.174，延迟谷底精确落在 d = 2。',
      }),
      delay_mismatch: translate({
        id: 'sysidPlayground.presetHint.delayMismatch',
        message:
          '总线纯滞后增至 d = 3 拍（15 ms）。注意图表 (a) 中的菱形基线 naive_fixed_d0：若朴素假设 d = 0，虽然解全为正数，阻尼却被压低约 69.6%、拟合 RMSE 放大近 5 倍。',
      }),
      friction_saturation: translate({
        id: 'sysidPlayground.presetHint.frictionSaturation',
        message:
          '高库仑摩擦 (0.72 N·m) 叠加 τ_max = 2.20 N·m 限幅（21.1% 饱和）。试着取消勾选“饱和配对掩码”，观察未掩码指令尖峰如何把 J 高估 30%、b 高估 123%、RMSE 暴增 16.5 倍。',
      }),
      excitation_poor: translate({
        id: 'sysidPlayground.presetHint.excitationPoor',
        message:
          '慢速近常速斜坡（0.80 rad/s）。此处“激励幅值”滑块控制微扰幅值 wobble_amp（默认 0.002 rad）：尽管训练 RMSE 低至 0.01913 且符号全正，κ = 35.878 > 30.0 触发拒标。把 wobble_amp 拉大即可观察 κ 坠落与误差收敛。',
      }),
    } satisfies Record<ExperimentName, string>,
    badgeCalibrated: translate({
      id: 'sysidPlayground.badge.calibrated',
      message: '已标定 · calibrated',
    }),
    badgeRefused: translate({
      id: 'sysidPlayground.badge.refused',
      message: '拒标 · uncalibrated',
    }),
    badgeError: translate({
      id: 'sysidPlayground.badge.error',
      message: '数值退化 · 拟合失败',
    }),
    warningLabels: {
      HIGH_CONDITION_NUMBER: translate({
        id: 'sysidPlayground.warning.highKappa',
        message: 'HIGH_CONDITION_NUMBER（κ > 30.0 共线性拒标）',
      }),
      UNPHYSICAL_RAW_ESTIMATE: translate({
        id: 'sysidPlayground.warning.unphysical',
        message: 'UNPHYSICAL_RAW_ESTIMATE（原始解越界，未静默钳位）',
      }),
      SATURATION_DETECTED: translate({
        id: 'sysidPlayground.warning.saturation',
        message: 'SATURATION_DETECTED（检测到转矩限幅）',
      }),
    } satisfies Record<SysIdWarningCode, string>,
    errorLabels: {
      INSUFFICIENT_UNSATURATED_SAMPLES: translate({
        id: 'sysidPlayground.error.insufficientSamples',
        message: '可用非饱和采样不足 3 拍：请降低激励幅值/摩擦或暂时关闭饱和掩码进行对照。',
      }),
      DEGENERATE_REGRESSOR: translate({
        id: 'sysidPlayground.error.degenerateRegressor',
        message: '回归矩阵存在零能量列（例如 wobble_amp = 0 的纯常速斜坡）：请增大微扰幅值。',
      }),
      SINGULAR_SYSTEM: translate({
        id: 'sysidPlayground.error.singularSystem',
        message: '正规方程奇异或近奇异：请适当增大岭回归正则化 λ 或增强激励。',
      }),
      INVALID_CONFIG: translate({
        id: 'sysidPlayground.error.invalidConfig',
        message: '参数配置非法：请重置当前预设。',
      }),
    } satisfies Record<SysIdErrorCode, string>,
    paramsHeading: translate({
      id: 'sysidPlayground.paramsHeading',
      message: '辨识工况与超参数调节',
    }),
    delayLabel: translate({
      id: 'sysidPlayground.delayLabel',
      message: '真实离散滞后 d_ticks',
    }),
    delayHint: translate({
      id: 'sysidPlayground.delayHint',
      message: '控制周期 dt = 5.0 ms，d = {d} 拍对应 {ms} ms 纯输入滞后。',
    }),
    coulombLabel: translate({
      id: 'sysidPlayground.coulombLabel',
      message: '真实库仑摩擦 τ_c',
    }),
    lambdaLabel: translate({
      id: 'sysidPlayground.lambdaLabel',
      message: '岭回归正则化 λ（对数）',
    }),
    lambdaHint: translate({
      id: 'sysidPlayground.lambdaHint',
      message: 'λ 过大（如 1e-2 以上）会压缩归一化参数幅值、引入正则化偏差。',
    }),
    ampRichLabel: translate({
      id: 'sysidPlayground.ampRichLabel',
      message: '多频激励幅值缩放 scale',
    }),
    ampPoorLabel: translate({
      id: 'sysidPlayground.ampPoorLabel',
      message: '微扰幅值 wobble_amp',
    }),
    ampRichHint: translate({
      id: 'sysidPlayground.ampRichHint',
      message: 'rich 模式缩放 4 频正弦幅值；拉高可能触发 τ_max 饱和限幅。',
    }),
    ampPoorHint: translate({
      id: 'sysidPlayground.ampPoorHint',
      message: 'excitation_poor 模式下控制叠加在 0.80 rad/s 斜坡上的 0.2 Hz 正弦微扰（默认 0.002 rad）。',
    }),
    maskToggleLabel: translate({
      id: 'sysidPlayground.maskToggleLabel',
      message: '启用饱和配对掩码 exclude_saturated',
    }),
    maskToggleHint: translate({
      id: 'sysidPlayground.maskToggleHint',
      message: '当 τ_cmd[k-d] 或 τ_cmd[k-d-1] 任一触及 ±τ_max 时整拍剔除，防止半拍饱和污染中点均值。',
    }),
    runtimeSummaryLabel: translate({
      id: 'sysidPlayground.runtimeSummaryLabel',
      message: '采样窗口 / 饱和统计',
    }),
    runtimeSatFmt: translate({
      id: 'sysidPlayground.runtimeSatFmt',
      message: '饱和 {sat}/{total} ({pct}%) · 剔除 {excl} · 有效 {used}/{win}',
    }),
    verdictCalibratedTitle: translate({
      id: 'sysidPlayground.verdict.calibratedTitle',
      message: '辨识通过：原始物理合法且条件数良好',
    }),
    verdictCalibratedBody: translate({
      id: 'sysidPlayground.verdict.calibratedBody',
      message:
        '选中延迟 d_hat = {dhat}（真值 {dtrue}），κ = {kappa} ≤ 30.0，留出集残差能量 {ered}，闭环 q RMSE {qred}。',
    }),
    verdictRefusedTitle: translate({
      id: 'sysidPlayground.verdict.refusedTitle',
      message: '已拒绝标定标签（calibrated = False）',
    }),
    verdictRefusedKappaBody: translate({
      id: 'sysidPlayground.verdict.refusedKappaBody',
      message:
        '列归一化条件数 κ = {kappa} > 30.0，训练 RMSE 仅 {rmse} 仍存在严重共线性陷阱，参数偏差可能误导前馈控制。',
    }),
    verdictRefusedUnphysicalBody: translate({
      id: 'sysidPlayground.verdict.refusedUnphysicalBody',
      message:
        '原始岭回归解违反 J > 0、b ≥ 0 或 τ_c ≥ 0（已如实保留未静默钳位），禁止直接用于前馈补偿。',
    }),
    kpiDelayLabel: translate({
      id: 'sysidPlayground.kpi.delay',
      message: '最优延迟 d_hat / 真值',
    }),
    kpiDelaySub: translate({
      id: 'sysidPlayground.kpi.delaySub',
      message: '{ms} ms（扫描 0..6 拍）',
    }),
    kpiRmseLabel: translate({
      id: 'sysidPlayground.kpi.rmse',
      message: '训练拟合 RMSE',
    }),
    kpiRmseSub: translate({
      id: 'sysidPlayground.kpi.rmseSub',
      message: '有效 {used} / 窗 {win} 拍',
    }),
    kpiKappaLabel: translate({
      id: 'sysidPlayground.kpi.kappa',
      message: 'Jacobi 条件数 κ',
    }),
    kpiKappaOkSub: translate({
      id: 'sysidPlayground.kpi.kappaOkSub',
      message: '阈值 ≤ 30.0（激励良好）',
    }),
    kpiKappaWarnSub: translate({
      id: 'sysidPlayground.kpi.kappaWarnSub',
      message: '超 30.0（严重共线性）',
    }),
    kpiRawLabel: translate({
      id: 'sysidPlayground.kpi.raw',
      message: '原始物理合法性',
    }),
    kpiRawValid: translate({
      id: 'sysidPlayground.kpi.rawValid',
      message: '合法 (True)',
    }),
    kpiRawInvalid: translate({
      id: 'sysidPlayground.kpi.rawInvalid',
      message: '越界 (False)',
    }),
    kpiRawSub: translate({
      id: 'sysidPlayground.kpi.rawSub',
      message: '不静默钳位原始解',
    }),
    kpiHoldoutEnergyLabel: translate({
      id: 'sysidPlayground.kpi.holdoutEnergy',
      message: '留出集残差能量变化',
    }),
    kpiHoldoutQLabel: translate({
      id: 'sysidPlayground.kpi.holdoutQ',
      message: '闭环留出 q RMSE',
    }),
    chartAHeading: translate({
      id: 'sysidPlayground.chartA.heading',
      message: '（a）参数辨识值 vs 真值基准与基线对照',
    }),
    chartABadge: translate({
      id: 'sysidPlayground.chartA.badge',
      message: '归一化至真值 = 1.00×',
    }),
    chartATitle: translate({
      id: 'sysidPlayground.chartA.title',
      message: '转动惯量 J、粘性阻尼 b 与库仑摩擦 τ_c 辨识结果对比图',
    }),
    chartADesc: translate({
      id: 'sysidPlayground.chartA.desc',
      message: '展示归一化至真值 1.0 的辨识参数条形图、真值基准竖线、CAD 初值以及固定 d=0 或未掩码饱和基线菱形标记；负数原始估计会向左延伸而不静默钳位。',
    }),
    chartALegendTruth: translate({
      id: 'sysidPlayground.chartA.legendTruth',
      message: '真值基准 (1.00×)',
    }),
    chartALegendEst: translate({
      id: 'sysidPlayground.chartA.legendEst',
      message: '当前辨识值',
    }),
    chartALegendInit: translate({
      id: 'sysidPlayground.chartA.legendInit',
      message: 'CAD 初值',
    }),
    chartALegendD0: translate({
      id: 'sysidPlayground.chartA.legendD0',
      message: 'naive_fixed_d0',
    }),
    chartALegendUnmasked: translate({
      id: 'sysidPlayground.chartA.legendUnmasked',
      message: 'unmasked_saturated',
    }),
    chartBHeading: translate({
      id: 'sysidPlayground.chartB.heading',
      message: '（b）统一窗口延迟扫描 RMSE 谷底曲线（d ∈ [0, 6]）',
    }),
    chartBBadge: translate({
      id: 'sysidPlayground.chartB.badge',
      message: '窗口 [7, 998] · ZOH 中点对齐',
    }),
    chartBTitle: translate({
      id: 'sysidPlayground.chartB.title',
      message: '候选离散延迟 d_ticks 与拟合残差 RMSE 曲线',
    }),
    chartBDesc: translate({
      id: 'sysidPlayground.chartB.desc',
      message: '绘制候选延迟 0 至 6 拍下的残差 RMSE 曲线，标出真值延迟线、最小 MSE 最优 d_hat 以及可选的未掩码饱和曲线对照；可点击或键盘聚焦各节点检视细节。',
    }),
    chartBLegendMain: translate({
      id: 'sysidPlayground.chartB.legendMain',
      message: '当前扫描曲线',
    }),
    chartBLegendUnmasked: translate({
      id: 'sysidPlayground.chartB.legendUnmasked',
      message: '未掩码饱和对照',
    }),
    chartBLegendTrueD: translate({
      id: 'sysidPlayground.chartB.legendTrueD',
      message: '真值 d_true',
    }),
    chartBLegendOpt: translate({
      id: 'sysidPlayground.chartB.legendOpt',
      message: '最优 d_hat',
    }),
    chartBPillOpt: translate({
      id: 'sysidPlayground.chartB.pillOpt',
      message: '最优 d={d}',
    }),
    chartBPillTrue: translate({
      id: 'sysidPlayground.chartB.pillTrue',
      message: '真值 d={d}',
    }),
    chartBPillD0: translate({
      id: 'sysidPlayground.chartB.pillD0',
      message: 'd=0 基线',
    }),
    chartBPillUnmasked: translate({
      id: 'sysidPlayground.chartB.pillUnmasked',
      message: '未掩码 d={d}',
    }),
    chartBInspectHint: translate({
      id: 'sysidPlayground.chartB.inspectHint',
      message: '点击或聚焦曲线节点可查看该候选延迟的 (J, b, τ_c)、RMSE 与 κ',
    }),
    chartBInspectFmt: translate({
      id: 'sysidPlayground.chartB.inspectFmt',
      message: 'd={d} ({ms} ms)：J={j} · b={b} · τ_c={tc} · RMSE={rmse} · κ={kappa} · valid={valid}',
    }),
    chartCHeading: translate({
      id: 'sysidPlayground.chartC.heading',
      message: '（c）条件数 κ 对数仪表条与归一化 Gram 特征谱',
    }),
    chartCBadge: translate({
      id: 'sysidPlayground.chartC.badge',
      message: 'κ = √(λ_max / λ_min)',
    }),
    chartCTitle: translate({
      id: 'sysidPlayground.chartC.title',
      message: '列归一化回归矩阵条件数 κ 对数仪表与特征值',
    }),
    chartCDesc: translate({
      id: 'sysidPlayground.chartC.desc',
      message: '在对数刻度 1 至 1000 上绘制当前条件数 κ 并标记 30.0 告警阈值线，下方列出 Gram 矩阵升序特征值 λ_min、λ_mid 与 λ_max。',
    }),
    chartCGaugeLabel: translate({
      id: 'sysidPlayground.chartC.gaugeLabel',
      message: 'κ 对数刻度 [1, 1000]',
    }),
    chartCWarnPill: translate({
      id: 'sysidPlayground.chartC.warnPill',
      message: '告警线 κ=30',
    }),
    chartCEigLabel: translate({
      id: 'sysidPlayground.chartC.eigLabel',
      message: 'Gram 特征值 (λ_min / λ_mid / λ_max)：',
    }),
    chartDHeading: translate({
      id: 'sysidPlayground.chartD.heading',
      message: '（d）校准前后闭环 PD + FF 跟踪波形对照',
    }),
    chartDTitle: translate({
      id: 'sysidPlayground.chartD.title',
      message: '校准前 CAD 初值与校准后辨识值的闭环跟踪波形对比',
    }),
    chartDDesc: translate({
      id: 'sysidPlayground.chartD.desc',
      message: '基于同一 simulateActuator 物理内核对比参考轨迹、CAD 初值前馈与辨识参数前馈的关节位置 q(t) 闭环响应；支持切换平滑阶跃与留出集多频正弦。',
    }),
    waveStepBtn: translate({
      id: 'sysidPlayground.wave.stepBtn',
      message: '平滑阶跃跟踪',
    }),
    waveHoldoutBtn: translate({
      id: 'sysidPlayground.wave.holdoutBtn',
      message: '留出集多频正弦',
    }),
    chartDLegendRef: translate({
      id: 'sysidPlayground.chartD.legendRef',
      message: '参考 q_ref',
    }),
    chartDLegendBefore: translate({
      id: 'sysidPlayground.chartD.legendBefore',
      message: '校准前 (CAD 初值)',
    }),
    chartDLegendAfter: translate({
      id: 'sysidPlayground.chartD.legendAfter',
      message: '校准后 (辨识值)',
    }),
    chartDMetaFmt: translate({
      id: 'sysidPlayground.chartD.metaFmt',
      message: 'q RMSE: {qb} → {qa} rad ({pct}) · dq RMSE: {dqb} → {dqa} rad/s',
    }),
    chartDPillBefore: translate({
      id: 'sysidPlayground.chartD.pillBefore',
      message: '前 RMSE {v}',
    }),
    chartDPillAfter: translate({
      id: 'sysidPlayground.chartD.pillAfter',
      message: '后 RMSE {v}',
    }),
    chartDStepNote: translate({
      id: 'sysidPlayground.chartD.stepNote',
      message: '五次平滑阶跃（0 → 0.85 rad，上升 0.34 s）同时激活惯量、阻尼与库仑摩擦前馈项。',
    }),
    chartDHoldoutNote: translate({
      id: 'sysidPlayground.chartD.holdoutNote',
      message: '与 Python CLI 完全同源的 4.0 s 独立多频正弦留出集（评估窗 [7, 798]）。',
    }),
    diagTitle: translate({
      id: 'sysidPlayground.diag.title',
      message: '完整延迟扫描明细表与基线对照（d = 0..6）',
    }),
    diagShow: translate({
      id: 'sysidPlayground.diag.show',
      message: '展开明细表',
    }),
    diagHide: translate({
      id: 'sysidPlayground.diag.hide',
      message: '收起明细表',
    }),
    diagColD: translate({id: 'sysidPlayground.diag.colD', message: 'd (拍)'}),
    diagColMs: translate({id: 'sysidPlayground.diag.colMs', message: '延迟 (ms)'}),
    diagColUsed: translate({id: 'sysidPlayground.diag.colUsed', message: '有效/剔除'}),
    diagColValid: translate({id: 'sysidPlayground.diag.colValid', message: '原值合法'}),
    diagBaseHeading: translate({
      id: 'sysidPlayground.diag.baseHeading',
      message: '基线诊断对照：',
    }),
    baselineD0Label: translate({
      id: 'sysidPlayground.baseline.d0',
      message: 'naive_fixed_d0（固定 d = 0）',
    }),
    baselineUnmaskedLabel: translate({
      id: 'sysidPlayground.baseline.unmasked',
      message: 'unmasked_saturated（未掩码饱和）',
    }),
  };
}
