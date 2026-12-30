import {translate} from '@docusaurus/Translate';
import type {ExperimentName, NullspaceVariant, SingularityVariant} from './simulation';

export function wholeBodyIkPlaygroundText() {
  return {
    eyebrow: translate({
      id: 'wbik.eyebrow',
      message: '交互式全身逆运动学演示台 · 纯 TypeScript 确定性镜像',
    }),
    title: translate({
      id: 'wbik.title',
      message: '移动操作底盘-机械臂零空间全身协同（Whole-Body IK）演示台',
    }),
    disclaimer: translate({
      id: 'wbik.disclaimer',
      message:
        '教学简化与安全边界声明：本演示台在浏览器内 1:1 镜像纯 Python 3 平面 6-DoF 运动学沙盒（全向底盘 m_b=3 + 三连杆臂 n_a=3，零外部依赖），不含刚体动力学、碰撞距离场、倾翻约束或执行器滞后；不构成 Pinocchio / Crocoddyl / cuRobo / MoveIt 2 / NEO 性能评测，绝不可替代三维 QP 全身控制器、碰撞检测、ISO 10218-1/2:2025 风险评估或硬接线急停 / STO 回路。',
    }),
    controlsRegionLabel: translate({
      id: 'wbik.controlsRegionLabel',
      message: '全身 IK 预设实验、目标位姿、协同模式、零空间与阻尼参数控制',
    }),
    presetsLabel: translate({
      id: 'wbik.presetsLabel',
      message: '4 组标准对照实验预设',
    }),
    resetPreset: translate({
      id: 'wbik.resetPreset',
      message: '重置当前预设',
    }),
    presets: {
      fixed_base_fail: translate({
        id: 'wbik.preset.fixedBaseFail',
        message: '固定底盘不可达 fixed_base_fail',
      }),
      coordinated_reach: translate({
        id: 'wbik.preset.coordinatedReach',
        message: '6-DoF 全身协同 coordinated_reach',
      }),
      joint_limit_nullspace: translate({
        id: 'wbik.preset.jointLimitNullspace',
        message: '零空间限位回避 joint_limit_nullspace',
      }),
      singularity_damping: translate({
        id: 'wbik.preset.singularityDamping',
        message: '奇异阻尼保护 singularity_damping',
      }),
    } satisfies Record<ExperimentName, string>,
    presetHints: {
      fixed_base_fail: translate({
        id: 'wbik.presetHint.fixedBaseFail',
        message:
          '目标 (1.95, 0.35) 距臂底座 1.7847 m，远超最大臂展 R_max = 1.10 m：固定底盘被迫把三连杆臂拉直陷入共线奇异（w_raw → 0），终末卡在 0.6847 m。可一键切至 6-DoF 全身协同对比。',
      }),
      coordinated_reach: translate({
        id: 'wbik.presetHint.coordinatedReach',
        message:
          '相同初始构型与目标 (1.95, 0.35, 0.20)：开启 6-DoF 全身协同后，底盘平滑前移 0.7255 m，第 112 步收敛至 0.000006 m，全程保持高可操作度（min w_raw = 2.5464）与健康关节裕度。',
      }),
      joint_limit_nullspace: translate({
        id: 'wbik.presetHint.jointLimitNullspace',
        message:
          '末端保持初始位姿不动，但机械臂贴近关节限位（margin_min = 0.0795）：切换无零空间 / λ=0 精确正交 / λ=0.15 阻尼泄漏及高阻尼衰减开关，量化观察零空间自运动与任务泄漏闭式恒等式。',
      }),
      singularity_damping: translate({
        id: 'wbik.presetHint.singularityDamping',
        message:
          '机械臂从近共线奇异姿态 q_a = [0, 0.005, -0.005] 启动：对比极小阻尼 λ=1e-4（增益尖峰 645.4×、超限比 279.5×）、固定阻尼 λ=0.10（峰值受限于 1/(2λ)=5.0）与二次平滑自适应阻尼的权衡。',
      }),
    } satisfies Record<ExperimentName, string>,
    subVariantsLabel: translate({
      id: 'wbik.subVariantsLabel',
      message: '子变体快捷对照',
    }),
    nullspaceVariants: {
      no_nullspace: translate({
        id: 'wbik.variant.noNullspace',
        message: '无零空间 (k₀=0)',
      }),
      nullspace_exact_lambda0: translate({
        id: 'wbik.variant.nullspaceExactLambda0',
        message: '精确正交 (λ=0, k₀=4)',
      }),
      nullspace_damped_015: translate({
        id: 'wbik.variant.nullspaceDamped015',
        message: '阻尼泄漏 (λ=0.15, k₀=4)',
      }),
    } satisfies Record<NullspaceVariant, string>,
    variantNullspaceDampedAtten: translate({
      id: 'wbik.variant.nullspaceDampedAtten',
      message: '阻尼衰减 (λ=0.15 + 衰减)',
    }),
    singularityVariants: {
      tiny_damping_1e4: translate({
        id: 'wbik.variant.tinyDamping1e4',
        message: '极小阻尼 (λ=1e-4)',
      }),
      fixed_damping_010: translate({
        id: 'wbik.variant.fixedDamping010',
        message: '固定阻尼 (λ=0.10)',
      }),
      adaptive_damping: translate({
        id: 'wbik.variant.adaptiveDamping',
        message: '自适应阻尼 (λ_max=0.25)',
      }),
    } satisfies Record<SingularityVariant, string>,
    compareToWholeBodyBtn: translate({
      id: 'wbik.quick.compareToWholeBody',
      message: '同目标切至 6-DoF 全身协同',
    }),
    compareToFixedBaseBtn: translate({
      id: 'wbik.quick.compareToFixedBase',
      message: '同目标切回固定底盘对照',
    }),
    overlayCounterpartLabel: translate({
      id: 'wbik.overlayCounterpartLabel',
      message: '叠加对照末端轨迹',
    }),
    // Header badges
    badgeConvergedFmt: translate({
      id: 'wbik.badge.convergedFmt',
      message: 'CONVERGED · Step {step}',
    }),
    badgeNotConverged: translate({
      id: 'wbik.badge.notConverged',
      message: 'NOT CONVERGED',
    }),
    badgeSingularStop: translate({
      id: 'wbik.badge.singularStop',
      message: 'SINGULAR STOP (λ=0)',
    }),
    badgeModeWholeBody: translate({
      id: 'wbik.badge.modeWholeBody',
      message: '6-DoF WHOLE-BODY',
    }),
    badgeModeFixedBase: translate({
      id: 'wbik.badge.modeFixedBase',
      message: 'FIXED BASE (3-DoF)',
    }),
    badgeAdaptiveDamping: translate({
      id: 'wbik.badge.adaptiveDamping',
      message: 'ADAPTIVE λ(σ_min)',
    }),
    badgeFixedDampingFmt: translate({
      id: 'wbik.badge.fixedDampingFmt',
      message: 'FIXED λ={val}',
    }),
    badgeSatCountFmt: translate({
      id: 'wbik.badge.satCountFmt',
      message: 'SAT ×{count}',
    }),
    singularAlertBanner: translate({
      id: 'wbik.singularAlertBanner',
      message:
        '无阻尼奇异中断：当前位形触发 3×3 高斯消元奇异拒收（pivot ≤ 1e-15）。请调高固定阻尼 λ > 0、开启自适应阻尼或切换 6-DoF 全身协同。',
    }),
    // Transport bar
    playLabel: translate({
      id: 'wbik.transport.play',
      message: '播放',
    }),
    pauseLabel: translate({
      id: 'wbik.transport.pause',
      message: '暂停',
    }),
    stepBackLabel: translate({
      id: 'wbik.transport.stepBack',
      message: '上一拍',
    }),
    stepForwardLabel: translate({
      id: 'wbik.transport.stepForward',
      message: '下一拍',
    }),
    timelineLabel: translate({
      id: 'wbik.transport.timelineLabel',
      message: '闭环时间轴',
    }),
    timelineReadoutFmt: translate({
      id: 'wbik.transport.timelineReadoutFmt',
      message: 'Step {step} / {total} · t = {t} s',
    }),
    jumpStartLabel: translate({
      id: 'wbik.transport.jumpStart',
      message: '初态 (Step 0)',
    }),
    jumpConvergeFmt: translate({
      id: 'wbik.transport.jumpConvergeFmt',
      message: '收敛步 (Step {step})',
    }),
    jumpPeakSatFmt: translate({
      id: 'wbik.transport.jumpPeakSatFmt',
      message: '峰值饱和 (Step {step})',
    }),
    jumpEndLabel: translate({
      id: 'wbik.transport.jumpEnd',
      message: '终态',
    }),
    // Left controls
    paramsTitle: translate({
      id: 'wbik.paramsTitle',
      message: '目标位姿与全身控制参数',
    }),
    targetSectionLabel: translate({
      id: 'wbik.target.sectionLabel',
      message: '期望末端位姿 x_des（支持画布拖拽与键盘微调）',
    }),
    targetXLabel: translate({
      id: 'wbik.target.xLabel',
      message: '目标 x_des',
    }),
    targetYLabel: translate({
      id: 'wbik.target.yLabel',
      message: '目标 y_des',
    }),
    targetPhiLabel: translate({
      id: 'wbik.target.phiLabel',
      message: '目标朝向 φ_des',
    }),
    targetDragHint: translate({
      id: 'wbik.target.dragHint',
      message: '可在右侧 2D 画布直接点击或拖拽红十字目标点；聚焦目标手柄后支持方向键（±0.05 m，Shift ±0.01 m）与 [ / ] 调节朝向。',
    }),
    modeLabel: translate({
      id: 'wbik.mode.label',
      message: '底盘-机械臂协同模式',
    }),
    modeFixedBase: translate({
      id: 'wbik.mode.fixedBase',
      message: '固定底盘 (3-DoF)',
    }),
    modeWholeBody: translate({
      id: 'wbik.mode.wholeBody',
      message: '6-DoF 全身协同',
    }),
    nullspaceSectionLabel: translate({
      id: 'wbik.nullspace.sectionLabel',
      message: '零空间次级任务（关节限位居中 H_lim）',
    }),
    nullspaceToggleLabel: translate({
      id: 'wbik.nullspace.toggleLabel',
      message: '启用零空间投影 (I − J^{#,W,λ} J) ξ₀',
    }),
    nullspaceGainLabel: translate({
      id: 'wbik.nullspace.gainLabel',
      message: '零空间增益 k₀',
    }),
    nullspaceAttenLabel: translate({
      id: 'wbik.nullspace.attenLabel',
      message: '高阻尼衰减 1 / (1 + (λ/λ_ref)²)',
    }),
    nullspaceFixedBaseHint: translate({
      id: 'wbik.nullspace.fixedBaseHint',
      message: '固定底盘下臂雅可比为 3×3 方阵，无冗余零空间（满秩且 λ=0 时投影恒为零）。',
    }),
    nullspaceOneStepFmt: translate({
      id: 'wbik.nullspace.oneStepFmt',
      message: '当前步任务泄漏 ‖J ξ_null‖ = {leak} · 闭式恒等式残差 = {err}',
    }),
    dampingSectionLabel: translate({
      id: 'wbik.damping.sectionLabel',
      message: '阻尼最小二乘（DLS）策略',
    }),
    dampingModeFixed: translate({
      id: 'wbik.damping.modeFixed',
      message: '固定阻尼 λ',
    }),
    dampingModeAdaptive: translate({
      id: 'wbik.damping.modeAdaptive',
      message: '自适应阻尼 λ(σ_min)',
    }),
    dampingFixedLabel: translate({
      id: 'wbik.damping.fixedLabel',
      message: '固定阻尼系数 λ',
    }),
    dampingQuickLabel: translate({
      id: 'wbik.damping.quickLabel',
      message: 'λ 快选芯片（自动切至固定阻尼）',
    }),
    dampingLambdaMaxLabel: translate({
      id: 'wbik.damping.lambdaMaxLabel',
      message: '自适应上限 λ_max',
    }),
    dampingSigmaThrLabel: translate({
      id: 'wbik.damping.sigmaThrLabel',
      message: '奇异激活阈值 σ_thr',
    }),
    dampingGainBoundFmt: translate({
      id: 'wbik.damping.gainBoundFmt',
      message: '当前 λ = {lam} · 奇异增益上界 1/(2λ) = {bound}',
    }),
    dampingGainUnbounded: translate({
      id: 'wbik.damping.gainUnbounded',
      message: '当前 λ = 0（无阻尼：精确正交，但在奇异点增益无上界 ∞）',
    }),
    // SVG #1: 2D Top-Down Workspace
    wsTitle: translate({
      id: 'wbik.ws.title',
      message: '俯视 2D 全身工作区与 2×2 平移可操作度椭圆',
    }),
    wsAriaLabel: translate({
      id: 'wbik.ws.ariaLabel',
      message:
        '2D 俯视工作区画布：展示全向底盘与三连杆臂当前构型、初始与当前臂最大可达圆、底盘与末端轨迹、2×2 平移可操作度椭圆及可拖拽目标位姿。',
    }),
    wsTagFmt: translate({
      id: 'wbik.ws.tagFmt',
      message: 'R_max = {reach} m · 距臂座 {dist} m',
    }),
    targetHandleAriaFmt: translate({
      id: 'wbik.ws.targetHandleAriaFmt',
      message: '可拖拽目标位姿手柄，当前 x={x} 米，y={y} 米，朝向 {phi} 弧度，可用方向键微调',
    }),
    pillBaseStart: translate({
      id: 'wbik.ws.pillBaseStart',
      message: '起点',
    }),
    pillTarget: translate({
      id: 'wbik.ws.pillTarget',
      message: '目标 x_des',
    }),
    pillOutOfReach: translate({
      id: 'wbik.ws.pillOutOfReach',
      message: '超臂展不可达',
    }),
    pillNearSingular: translate({
      id: 'wbik.ws.pillNearSingular',
      message: '近奇异区',
    }),
    legendBaseTrail: translate({
      id: 'wbik.legend.baseTrail',
      message: '底盘轨迹',
    }),
    legendEeTrail: translate({
      id: 'wbik.legend.eeTrail',
      message: '末端轨迹',
    }),
    legendCounterpart: translate({
      id: 'wbik.legend.counterpart',
      message: '对照末端轨迹',
    }),
    legendReachNow: translate({
      id: 'wbik.legend.reachNow',
      message: '当前臂可达圆 (R_max=1.10 m)',
    }),
    legendReachInit: translate({
      id: 'wbik.legend.reachInit',
      message: '初始可达参考圆',
    }),
    legendEllipse: translate({
      id: 'wbik.legend.ellipse',
      message: '2×2 平移可操作度椭圆（缩放预览）',
    }),
    legendJointHealth: translate({
      id: 'wbik.legend.jointHealth',
      message: '关节着色：绿 ≥20% · 琥珀 10–20% · 红 <10% 裕度',
    }),
    wsFootnoteFmt: translate({
      id: 'wbik.ws.footnoteFmt',
      message:
        '底盘 q_b = ({xb} m, {yb} m, {thb} rad) · 末端 x_ee = ({xee} m, {yee} m, {phiee} rad) · 2×2 半轴 ({a}, {b})',
    }),
    // SVG #2: Joint Limits & Velocity Saturation
    jointsTitle: translate({
      id: 'wbik.joints.title',
      message: '三关节限位裕度轨道与统一比例速度饱和',
    }),
    jointsAriaLabel: translate({
      id: 'wbik.joints.ariaLabel',
      message:
        '三关节限位与速度饱和面板：展示 q1、q2、q3 在硬限位区间内的位置、偏好中点与裕度百分比，以及统一比例速度饱和比。',
    }),
    jointsTagFmt: translate({
      id: 'wbik.joints.tagFmt',
      message: 'H_lim = {h} · 最小裕度 {margin}%',
    }),
    trackSatLabel: translate({
      id: 'wbik.joints.trackSatLabel',
      message: '速度饱和比 max|ξ|/ξ_max',
    }),
    satOkTag: translate({
      id: 'wbik.joints.satOkTag',
      message: 'OK',
    }),
    satActiveTag: translate({
      id: 'wbik.joints.satActiveTag',
      message: 'SAT',
    }),
    legendJointPref: translate({
      id: 'wbik.joints.legendPref',
      message: '竖线 = 居中偏好角 q_pref',
    }),
    legendJointDanger: translate({
      id: 'wbik.joints.legendDanger',
      message: '两端阴影 = 10% 近限位警戒带',
    }),
    legendSatLine: translate({
      id: 'wbik.joints.legendSatLine',
      message: '1.0× 虚线 = 统一比例限速阈值（保持末端方向）',
    }),
    jointsFootnoteFmt: translate({
      id: 'wbik.joints.footnoteFmt',
      message:
        '指令 ξ_cmd = [vx={vx}, vy={vy} m/s, ωz={wz} | q̇=({dq1}, {dq2}, {dq3}) rad/s] · 饱和步 {sat}/{tot}',
    }),
    // SVG #3: Dual-Axis Time Series
    curveTitle: translate({
      id: 'wbik.curve.title',
      message: '末端跟踪误差与奇异值 / 可操作度双轴时间曲线',
    }),
    curveAriaLabel: translate({
      id: 'wbik.curve.ariaLabel',
      message:
        '双轴时间曲线图：左轴显示末端位置误差 pos_err_m 与 0.005 米收敛阈值线，右轴显示最小奇异值 σ_min 或 Yoshikawa 可操作度 w_raw 与 σ_thr 阻尼激活区；点击图面可跳转对应时间步。',
    }),
    curveMetricSigma: translate({
      id: 'wbik.curve.metricSigma',
      message: '右轴：σ_min',
    }),
    curveMetricManip: translate({
      id: 'wbik.curve.metricManip',
      message: '右轴：w_raw',
    }),
    legendPosErr: translate({
      id: 'wbik.curve.legendPosErr',
      message: '位置误差 pos_err_m（左轴）',
    }),
    legendTolLine: translate({
      id: 'wbik.curve.legendTolLine',
      message: '0.005 m 收敛阈值',
    }),
    legendRightSigma: translate({
      id: 'wbik.curve.legendRightSigma',
      message: '最小奇异值 σ_min（右轴）',
    }),
    legendRightManip: translate({
      id: 'wbik.curve.legendRightManip',
      message: 'Yoshikawa 可操作度 w_raw（右轴）',
    }),
    legendDampZone: translate({
      id: 'wbik.curve.legendDampZone',
      message: 'σ_min < σ_thr 阻尼激活区',
    }),
    curveFootnoteFmt: translate({
      id: 'wbik.curve.footnoteFmt',
      message:
        'Step {step}: pos_err = {pos} m · ori_err = {ori} rad · σ_min = {sig} · w_raw = {wraw} · λ = {lam}（点击曲线跳步）',
    }),
    // Bottom KPI cards
    kpiErrTitle: translate({
      id: 'wbik.kpi.errTitle',
      message: '当前末端位置 / 姿态误差',
    }),
    kpiErrSubFmt: translate({
      id: 'wbik.kpi.errSubFmt',
      message: '终末 {fpos} m · 姿态 {ori} rad · 收敛步 {cstep}',
    }),
    kpiSingTitle: translate({
      id: 'wbik.kpi.singTitle',
      message: '最小奇异值 σ_min / w_raw',
    }),
    kpiSingSubFmt: translate({
      id: 'wbik.kpi.singSubFmt',
      message: 'w_scaled = {wsc} · 条件数 κ = {cond}',
    }),
    kpiDampTitle: translate({
      id: 'wbik.kpi.dampTitle',
      message: '当前阻尼 λ / 任务泄漏',
    }),
    kpiDampSubFmt: translate({
      id: 'wbik.kpi.dampSubFmt',
      message: '全程峰值增益 {pgain}× · 最大泄漏 {mleak}',
    }),
    kpiMarginTitle: translate({
      id: 'wbik.kpi.marginTitle',
      message: '最小关节裕度 / 底盘里程',
    }),
    kpiMarginSubFmt: translate({
      id: 'wbik.kpi.marginSubFmt',
      message: 'H_lim = {h} · 底盘行驶 {travel} m',
    }),
    // Dynamic reference comparison table
    tableTitle: translate({
      id: 'wbik.table.title',
      message: '四组标准预设实时对照表（浏览器内核动态计算，点击行切换）',
    }),
    tableColExp: translate({
      id: 'wbik.table.colExp',
      message: '实验 / 变体',
    }),
    tableColMode: translate({
      id: 'wbik.table.colMode',
      message: '自由度',
    }),
    tableColConv: translate({
      id: 'wbik.table.colConv',
      message: '收敛',
    }),
    tableColPosErr: translate({
      id: 'wbik.table.colPosErr',
      message: '终末误差 (m)',
    }),
    tableColWRaw: translate({
      id: 'wbik.table.colWRaw',
      message: '终末 w_raw',
    }),
    tableColMargin: translate({
      id: 'wbik.table.colMargin',
      message: '终末裕度',
    }),
    tableColGain: translate({
      id: 'wbik.table.colGain',
      message: '峰值增益',
    }),
    tableColLeak: translate({
      id: 'wbik.table.colLeak',
      message: '最大泄漏',
    }),
    tableColTravel: translate({
      id: 'wbik.table.colTravel',
      message: '底盘里程 (m)',
    }),
    tableConvYesFmt: translate({
      id: 'wbik.table.convYesFmt',
      message: '第 {step} 步',
    }),
    tableConvNo: translate({
      id: 'wbik.table.convNo',
      message: '未收敛',
    }),
    tableActiveTag: translate({
      id: 'wbik.table.activeTag',
      message: '当前',
    }),
    tableOrthSummaryFmt: translate({
      id: 'wbik.table.orthSummaryFmt',
      message:
        '单步零空间正交与泄漏实测（joint_limit_nullspace）：λ=0 → {l0} · λ=0.15 → {l15} · λ=0.15+衰减 → {l15a}；严格共线奇异 w_raw = {wcol}',
    }),
    // Unit templates (pure numeric values passed in, units only here)
    metersFmt: translate({
      id: 'wbik.fmt.meters',
      message: '{val} m',
    }),
    radFmt: translate({
      id: 'wbik.fmt.rad',
      message: '{val} rad',
    }),
    pctFmt: translate({
      id: 'wbik.fmt.pct',
      message: '{val}%',
    }),
    timesFmt: translate({
      id: 'wbik.fmt.times',
      message: '{val}×',
    }),
    notConvergedDash: translate({
      id: 'wbik.fmt.notConvergedDash',
      message: '—',
    }),
  };
}
