import {translate} from '@docusaurus/Translate';
import type {ControlMode, ScenarioPresetId} from './simulation';

export function bimanualPlaygroundText() {
  return {
    eyebrow: translate({
      id: 'bimanualPlayground.eyebrow',
      message: '交互式双臂力控演示台 · 纯 TypeScript 500 Hz RK4 代理',
    }),
    title: translate({
      id: 'bimanualPlayground.title',
      message: '双臂协同阻抗控制与内力分配实时演示台',
    }),
    disclaimer: translate({
      id: 'bimanualPlayground.disclaimer',
      message:
        '声明：本组件在浏览器内以纯 TypeScript（零外部依赖）1:1 镜像本沙盒的 6-DoF 牛顿-欧拉 500 Hz RK4 动力学、SO(3) 李代数映射、抓取矩阵加权伪逆 G_W^+、零空间内力钳位与库伦静/动摩擦锥模型。默认 0.4 m 箱体及 r_L/r_R 对齐 VLA 第 15 章 §8.4 习题 1，其余质量、摩擦、增益、上限与脉冲均为理想化示例参数，不替代 MuJoCo/Isaac Lab 多刚体动力学或真机标定。',
    }),
    controlsRegionLabel: translate({
      id: 'bimanualPlayground.controlsRegionLabel',
      message: '场景预设与播放控制',
    }),
    presetsLabel: translate({
      id: 'bimanualPlayground.presetsLabel',
      message: '7 组可复现场景预设',
    }),
    play: translate({id: 'bimanualPlayground.play', message: '播放'}),
    pause: translate({id: 'bimanualPlayground.pause', message: '暂停'}),
    stepForward: translate({
      id: 'bimanualPlayground.stepForward',
      message: '单步 +0.02 s',
    }),
    resetScenario: translate({
      id: 'bimanualPlayground.resetScenario',
      message: '重置场景',
    }),
    badgeOk: translate({
      id: 'bimanualPlayground.badgeOk',
      message: '安全完成搬运',
    }),
    badgeClampedOk: translate({
      id: 'bimanualPlayground.badgeClampedOk',
      message: '钳位保护 · 完成搬运',
    }),
    badgeRescueOk: translate({
      id: 'bimanualPlayground.badgeRescueOk',
      message: '自适应防滑 · 刹停恢复',
    }),
    badgeOverlimit: translate({
      id: 'bimanualPlayground.badgeOverlimit',
      message: '法向力超限告警',
    }),
    badgeSlipDrop: translate({
      id: 'bimanualPlayground.badgeSlipDrop',
      message: '掉落 · 滑移超限',
    }),
    badgeSeparatedDrop: translate({
      id: 'bimanualPlayground.badgeSeparatedDrop',
      message: '掉落 · 单侧受拉分离',
    }),
    badgeObjectDrop: translate({
      id: 'bimanualPlayground.badgeObjectDrop',
      message: '掉落 · 高度跌破阈值',
    }),
    badgeSlipRecovered: translate({
      id: 'bimanualPlayground.badgeSlipRecovered',
      message: '存在短暂微滑 · 已恢复',
    }),
    paramsHeading: translate({
      id: 'bimanualPlayground.paramsHeading',
      message: '控制律、接触与扰动参数',
    }),
    modeLabel: translate({
      id: 'bimanualPlayground.modeLabel',
      message: '控制模式',
    }),
    modeOptions: {
      rigid_independent: translate({
        id: 'bimanualPlayground.mode.rigid_independent',
        message: '刚性独立 PD',
      }),
      impedance_unprotected: translate({
        id: 'bimanualPlayground.mode.impedance_unprotected',
        message: '无钳位阻抗',
      }),
      impedance_protected: translate({
        id: 'bimanualPlayground.mode.impedance_protected',
        message: '零空间钳位阻抗',
      }),
    } satisfies Record<ControlMode, string>,
    adaptiveToggle: translate({
      id: 'bimanualPlayground.adaptiveToggle',
      message: 'adaptive_squeeze（防滑自适应增压救援）',
    }),
    adaptiveHint: translate({
      id: 'bimanualPlayground.adaptiveHint',
      message:
        '仅在零空间钳位阻抗模式下生效：利用名义摩擦估计 μ̂ = 0.50，当切向利用率 > 0.85 或受拉分离时按 1.25× 安全系数、500 N/s 限速平滑增压（受 f_int_max 限制）。',
    }),
    fGripLabel: translate({
      id: 'bimanualPlayground.fGripLabel',
      message: '目标夹持内力 f_grip_des (N)',
    }),
    fIntMaxLabel: translate({
      id: 'bimanualPlayground.fIntMaxLabel',
      message: '法向安全上限 f_int_max (N)',
    }),
    muStaticLabel: translate({
      id: 'bimanualPlayground.muStaticLabel',
      message: '静摩擦系数 μ_s',
    }),
    muKineticPrefix: translate({
      id: 'bimanualPlayground.muKineticPrefix',
      message: '动摩擦 μ_k = 0.85·μ_s',
    }),
    biasGroupLabel: translate({
      id: 'bimanualPlayground.biasGroupLabel',
      message: '从臂三维标定偏差 offset_o (mm)',
    }),
    biasWindowLabel: translate({
      id: 'bimanualPlayground.biasWindowLabel',
      message: '作用窗口',
    }),
    biasXLabel: translate({
      id: 'bimanualPlayground.biasXLabel',
      message: 'Δx (mm)',
    }),
    biasYLabel: translate({
      id: 'bimanualPlayground.biasYLabel',
      message: 'Δy (mm)',
    }),
    biasZLabel: translate({
      id: 'bimanualPlayground.biasZLabel',
      message: 'Δz (mm)',
    }),
    biasHint: translate({
      id: 'bimanualPlayground.biasHint',
      message: 'Δx < 0 表示从臂向箱内挤压；Δx > 0 表示向外拉扯（易触发单侧受拉分离）。',
    }),
    distForceGroupLabel: translate({
      id: 'bimanualPlayground.distForceGroupLabel',
      message: '外部扰动力脉冲 F_ext,W (N)',
    }),
    distTorqueGroupLabel: translate({
      id: 'bimanualPlayground.distTorqueGroupLabel',
      message: '外部扰动力矩脉冲 M_ext,O (N·m)',
    }),
    distForceXLabel: translate({
      id: 'bimanualPlayground.distForceXLabel',
      message: 'Fx (N)',
    }),
    distForceYLabel: translate({
      id: 'bimanualPlayground.distForceYLabel',
      message: 'Fy (N)',
    }),
    distForceZLabel: translate({
      id: 'bimanualPlayground.distForceZLabel',
      message: 'Fz (N)',
    }),
    distTorqueXLabel: translate({
      id: 'bimanualPlayground.distTorqueXLabel',
      message: 'Mx (N·m)',
    }),
    distTorqueYLabel: translate({
      id: 'bimanualPlayground.distTorqueYLabel',
      message: 'My (N·m)',
    }),
    distTorqueZLabel: translate({
      id: 'bimanualPlayground.distTorqueZLabel',
      message: 'Mz (N·m)',
    }),
    alertSepTitle: translate({
      id: 'bimanualPlayground.alertSepTitle',
      message: '单侧受拉分离告警：',
    }),
    alertSepBody: translate({
      id: 'bimanualPlayground.alertSepBody',
      message: '至少一侧法向力 f_n ≤ 0，平垫无法施加拉力，接触旋量已置零并触发自由落体滑移。',
    }),
    alertSlipTitle: translate({
      id: 'bimanualPlayground.alertSlipTitle',
      message: '库伦静摩擦锥失守：',
    }),
    alertSlipBody: translate({
      id: 'bimanualPlayground.alertSlipBody',
      message: '切向力需求突破 μ_s·f_n，切向传递被钳位至动摩擦 μ_k·f_n，接触垫产生滑移位移。',
    }),
    alertOverlimitTitle: translate({
      id: 'bimanualPlayground.alertOverlimitTitle',
      message: '单臂法向力越界：',
    }),
    alertOverlimitBody: translate({
      id: 'bimanualPlayground.alertOverlimitBody',
      message: '峰值法向力突破安全上限 f_int_max。可切换至“零空间钳位阻抗”在不扰动运动旋量前提下削峰。',
    }),
    alertClampTitle: translate({
      id: 'bimanualPlayground.alertClampTitle',
      message: '零空间内力钳位生效：',
    }),
    alertClampBody: translate({
      id: 'bimanualPlayground.alertClampBody',
      message: '控制器仅按 α ∈ [0, 1] 缩放零空间内力 f_int，使 G(α·f_int) = 0 严格成立。',
    }),
    alertAdaptiveTitle: translate({
      id: 'bimanualPlayground.alertAdaptiveTitle',
      message: '防滑自适应增压救援激活：',
    }),
    alertAdaptiveBody: translate({
      id: 'bimanualPlayground.alertAdaptiveBody',
      message: '切向利用率触及 0.85 阈值，正沿 500 N/s 限速斜坡提升目标夹持内力以恢复摩擦裕度。',
    }),
    kpiOutcomeLabel: translate({
      id: 'bimanualPlayground.kpiOutcomeLabel',
      message: '搬运结果 / 步数',
    }),
    kpiOutcomeOk: translate({
      id: 'bimanualPlayground.kpiOutcomeOk',
      message: '完成 ok',
    }),
    kpiOutcomeSlipDrop: translate({
      id: 'bimanualPlayground.kpiOutcomeSlipDrop',
      message: 'slip_exceeded',
    }),
    kpiOutcomeObjDrop: translate({
      id: 'bimanualPlayground.kpiOutcomeObjDrop',
      message: 'object_dropped',
    }),
    kpiTicksUnit: translate({
      id: 'bimanualPlayground.kpiTicksUnit',
      message: '拍',
    }),
    kpiNormalLabel: translate({
      id: 'bimanualPlayground.kpiNormalLabel',
      message: '法向力峰值 / 谷值',
    }),
    kpiLimitPrefix: translate({
      id: 'bimanualPlayground.kpiLimitPrefix',
      message: '上限',
    }),
    kpiInternalLabel: translate({
      id: 'bimanualPlayground.kpiInternalLabel',
      message: '最大内力 / 钳位拍数',
    }),
    kpiClampUnit: translate({
      id: 'bimanualPlayground.kpiClampUnit',
      message: '拍钳位',
    }),
    kpiRigidNoNull: translate({
      id: 'bimanualPlayground.kpiRigidNoNull',
      message: '刚性模式无零空间',
    }),
    kpiFrictionLabel: translate({
      id: 'bimanualPlayground.kpiFrictionLabel',
      message: '峰值利用率 / 最大滑移',
    }),
    kpiSlipUnit: translate({
      id: 'bimanualPlayground.kpiSlipUnit',
      message: '拍打滑',
    }),
    kpiPosErrLabel: translate({
      id: 'bimanualPlayground.kpiPosErrLabel',
      message: '最大 / 终点位置误差',
    }),
    kpiPosErrSubPrefix: translate({
      id: 'bimanualPlayground.kpiPosErrSubPrefix',
      message: '最大 / 终点',
    }),
    kpiNullResLabel: translate({
      id: 'bimanualPlayground.kpiNullResLabel',
      message: '零空间残差 ‖G·f_int‖₂',
    }),
    kpiExactZeroNote: translate({
      id: 'bimanualPlayground.kpiExactZeroNote',
      message: '理论值为 0',
    }),
    frontViewHeading: translate({
      id: 'bimanualPlayground.frontViewHeading',
      message: '正面（x–z）双臂夹持与接触受力视图',
    }),
    frontViewBadge: translate({
      id: 'bimanualPlayground.frontViewBadge',
      message: '等比例 SCALE_X = SCALE_Z',
    }),
    frontViewAriaLabel: translate({
      id: 'bimanualPlayground.frontViewAriaLabel',
      message:
        '二维正面 x–z 双臂夹持受力示意图，显示期望箱体虚框、实际旋转箱体、左右夹爪平垫、分离间隙、滑移偏移、零空间钳位护盾、法向与切向接触力矢量、外力与力矩脉冲以及从臂标定偏差',
    }),
    coneHeading: translate({
      id: 'bimanualPlayground.coneHeading',
      message: '双臂库伦静/动摩擦锥相图',
    }),
    coneAriaLabel: translate({
      id: 'bimanualPlayground.coneAriaLabel',
      message:
        '双臂库伦摩擦锥相图，横轴为法向夹持力 f_n，纵轴为切向力模长 ‖f_t‖₂，绘制静摩擦 μ_s 边界、动摩擦 μ_k 边界、法向安全上限 f_int_max、分离禁区以及左右臂历史轨迹和实时工作点',
    }),
    seriesHeading: translate({
      id: 'bimanualPlayground.seriesHeading',
      message: '同步诊断时序图（点击拖动或键盘左右键定位游标）',
    }),
    seriesBadge: translate({
      id: 'bimanualPlayground.seriesBadge',
      message: '500 Hz · dt = 0.002 s',
    }),
    seriesAriaLabel: translate({
      id: 'bimanualPlayground.seriesAriaLabel',
      message:
        '同步诊断时序图，上方展示左右臂法向力与夹持状态 f_grip_state，中部展示峰值摩擦利用率 util_max 与 η=1.0 界线，下方展示零空间钳位因子 clamp_alpha 与最大垫面滑移位移',
    }),
    seriesSubNormal: translate({
      id: 'bimanualPlayground.seriesSubNormal',
      message: '法向力 f_n,L / f_n,R 与 f_grip_state (N)',
    }),
    seriesSubUtil: translate({
      id: 'bimanualPlayground.seriesSubUtil',
      message: '峰值摩擦利用率 util_max（图示封顶）',
    }),
    seriesSubClampSlip: translate({
      id: 'bimanualPlayground.seriesSubClampSlip',
      message: '零空间钳位因子 α ∈ [0,1] 与滑移位移 (mm)',
    }),
    svgTagLeftArm: translate({
      id: 'bimanualPlayground.svgTagLeftArm',
      message: 'L',
    }),
    svgTagRightArm: translate({
      id: 'bimanualPlayground.svgTagRightArm',
      message: 'R',
    }),
    svgTagDesired: translate({
      id: 'bimanualPlayground.svgTagDesired',
      message: '期望框',
    }),
    svgTagSepGap: translate({
      id: 'bimanualPlayground.svgTagSepGap',
      message: '受拉分离',
    }),
    svgTagClampShield: translate({
      id: 'bimanualPlayground.svgTagClampShield',
      message: '钳位护盾',
    }),
    svgTagSepZone: translate({
      id: 'bimanualPlayground.svgTagSepZone',
      message: '分离区 f_n≤0',
    }),
    svgTagSlipZone: translate({
      id: 'bimanualPlayground.svgTagSlipZone',
      message: '打滑区',
    }),
    svgTagStickZone: translate({
      id: 'bimanualPlayground.svgTagStickZone',
      message: '粘着区',
    }),
    svgTagMaxLimit: translate({
      id: 'bimanualPlayground.svgTagMaxLimit',
      message: 'f_int_max',
    }),
    svgTagUtilLimit: translate({
      id: 'bimanualPlayground.svgTagUtilLimit',
      message: 'η=1.0',
    }),
    svgTagUtilCap: translate({
      id: 'bimanualPlayground.svgTagUtilCap',
      message: '封顶显示',
    }),
    svgTagSlipLimit: translate({
      id: 'bimanualPlayground.svgTagSlipLimit',
      message: '30 mm',
    }),
    svgTagDistBand: translate({
      id: 'bimanualPlayground.svgTagDistBand',
      message: '扰动',
    }),
    svgTagBias: translate({
      id: 'bimanualPlayground.svgTagBias',
      message: '偏差',
    }),
    legendDesired: translate({
      id: 'bimanualPlayground.legendDesired',
      message: '期望箱体 / 轨迹',
    }),
    legendFnLeft: translate({
      id: 'bimanualPlayground.legendFnLeft',
      message: '左臂 f_n,L',
    }),
    legendFnRight: translate({
      id: 'bimanualPlayground.legendFnRight',
      message: '右臂 f_n,R',
    }),
    legendFt: translate({
      id: 'bimanualPlayground.legendFt',
      message: '切向力 f_t',
    }),
    legendExtForce: translate({
      id: 'bimanualPlayground.legendExtForce',
      message: '外力脉冲 / 偏差',
    }),
    legendClampShield: translate({
      id: 'bimanualPlayground.legendClampShield',
      message: '零空间钳位护盾',
    }),
    legendMuStatic: translate({
      id: 'bimanualPlayground.legendMuStatic',
      message: '静摩擦 μ_s·f_n',
    }),
    legendMuKinetic: translate({
      id: 'bimanualPlayground.legendMuKinetic',
      message: '动摩擦 μ_k·f_n',
    }),
    legendGripState: translate({
      id: 'bimanualPlayground.legendGripState',
      message: 'f_grip_state',
    }),
    legendUtilMax: translate({
      id: 'bimanualPlayground.legendUtilMax',
      message: 'util_max',
    }),
    legendClampAlpha: translate({
      id: 'bimanualPlayground.legendClampAlpha',
      message: 'clamp_alpha',
    }),
    legendSlipDisp: translate({
      id: 'bimanualPlayground.legendSlipDisp',
      message: '滑移位移 (mm)',
    }),
    legendBandDist: translate({
      id: 'bimanualPlayground.legendBandDist',
      message: '扰动脉冲区间',
    }),
    legendBandSlip: translate({
      id: 'bimanualPlayground.legendBandSlip',
      message: '打滑 / 分离区间',
    }),
    legendBandClamp: translate({
      id: 'bimanualPlayground.legendBandClamp',
      message: '钳位生效',
    }),
    cursorLabel: translate({
      id: 'bimanualPlayground.cursorLabel',
      message: '时间游标检视 (s)',
    }),
    snapTime: translate({
      id: 'bimanualPlayground.snapTime',
      message: '时刻 / 拍号',
    }),
    snapNormal: translate({
      id: 'bimanualPlayground.snapNormal',
      message: 'f_n (L / R)',
    }),
    snapTangential: translate({
      id: 'bimanualPlayground.snapTangential',
      message: '‖f_t‖₂ (L / R)',
    }),
    snapUtil: translate({
      id: 'bimanualPlayground.snapUtil',
      message: 'util_max',
    }),
    snapClampGrip: translate({
      id: 'bimanualPlayground.snapClampGrip',
      message: 'α / f_grip_state',
    }),
    snapSlipErr: translate({
      id: 'bimanualPlayground.snapSlipErr',
      message: '滑移 / 位置误差',
    }),
    dualityToggleTitle: translate({
      id: 'bimanualPlayground.dualityToggleTitle',
      message: '抓取对偶与 m/mm 缩放不变性校验（VLA 第 15 章习题 1）',
    }),
    dualityToggleShow: translate({
      id: 'bimanualPlayground.dualityToggleShow',
      message: '展开校验表',
    }),
    dualityToggleHide: translate({
      id: 'bimanualPlayground.dualityToggleHide',
      message: '收起校验表',
    }),
    dualityIntro: translate({
      id: 'bimanualPlayground.dualityIntro',
      message:
        '在浏览器端实时执行 runDualityAndScaling()（r_L = (-0.2, 0, 0) m，r_R = (0.2, 0, 0) m，l_c = 0.2 m，缩放系数 s = 1000），对比未加权 I_12 与特征长度加权 W 在 m 与 mm 单位制下的力分配差异。',
    }),
    dualityColWeighting: translate({
      id: 'bimanualPlayground.dualityColWeighting',
      message: '权重矩阵',
    }),
    dualityColRightInv: translate({
      id: 'bimanualPlayground.dualityColRightInv',
      message: '右逆误差',
    }),
    dualityColNullRes: translate({
      id: 'bimanualPlayground.dualityColNullRes',
      message: '零空间残差',
    }),
    dualityColWOrtho: translate({
      id: 'bimanualPlayground.dualityColWOrtho',
      message: 'W 正交误差',
    }),
    dualityColPower: translate({
      id: 'bimanualPlayground.dualityColPower',
      message: '功率守恒误差',
    }),
    dualityColMotDiff: translate({
      id: 'bimanualPlayground.dualityColMotDiff',
      message: 'm/mm 运动差',
    }),
    dualityColIntDiff: translate({
      id: 'bimanualPlayground.dualityColIntDiff',
      message: 'm/mm 内力差',
    }),
    dualityColInvariant: translate({
      id: 'bimanualPlayground.dualityColInvariant',
      message: '缩放不变',
    }),
    dualityYes: translate({
      id: 'bimanualPlayground.dualityYes',
      message: 'True',
    }),
    dualityNo: translate({
      id: 'bimanualPlayground.dualityNo',
      message: 'False',
    }),
    dualityIdemLabel: translate({
      id: 'bimanualPlayground.dualityIdemLabel',
      message: '投影幂等误差 ‖N² − N‖_F',
    }),
    dualityMzLabel: translate({
      id: 'bimanualPlayground.dualityMzLabel',
      message: '纯 M_z = 1.0 N·m 分配（力偶 / 腕力矩）',
    }),
    dualityMzForceTag: translate({
      id: 'bimanualPlayground.dualityMzForceTag',
      message: '力偶贡献',
    }),
    dualityMzWristTag: translate({
      id: 'bimanualPlayground.dualityMzWristTag',
      message: '腕力矩贡献',
    }),
    presets: {
      nominal: translate({
        id: 'bimanualPlayground.preset.nominal',
        message: '常规搬运 35 N',
      }),
      slip_low_grip: translate({
        id: 'bimanualPlayground.preset.slip_low_grip',
        message: '低夹持力滑落 12 N',
      }),
      slip_rescue: translate({
        id: 'bimanualPlayground.preset.slip_rescue',
        message: '自适应防滑救援',
      }),
      overlimit_cmd_95n: translate({
        id: 'bimanualPlayground.preset.overlimit_cmd_95n',
        message: '指令超限 95 N 钳位',
      }),
      overlimit_bias_2mm: translate({
        id: 'bimanualPlayground.preset.overlimit_bias_2mm',
        message: '2 mm 刚性挤压尖峰',
      }),
      tensile_separation: translate({
        id: 'bimanualPlayground.preset.tensile_separation',
        message: '受拉分离掉落',
      }),
      disturbance_recovery: translate({
        id: 'bimanualPlayground.preset.disturbance_recovery',
        message: '扰动脉冲与偏移恢复',
      }),
    } satisfies Record<ScenarioPresetId, string>,
    presetHints: {
      nominal: translate({
        id: 'bimanualPlayground.presetHint.nominal',
        message:
          '35 N 预紧力满足重力搬运摩擦裕度（峰值利用率 0.606 < 1.0），三种控制模式均零滑落、零超限并精准收敛至终点。',
      }),
      slip_low_grip: translate({
        id: 'bimanualPlayground.presetHint.slip_low_grip',
        message:
          '12 N 法向力不足以承载单臂分担的 9.81 N 重力切向负荷（箱体总重 19.62 N，μ_s = 0.50 时单臂需 f_n ≥ 19.62 N）；单独的零空间钳位无法防滑，箱体于 41 拍滑落。',
      }),
      slip_rescue: translate({
        id: 'bimanualPlayground.presetHint.slip_rescue',
        message:
          '开启 adaptive_squeeze 后，控制器检测到利用率越界即按 500 N/s 平滑增压至 27.00 N，15 拍内刹停微滑（6.1 mm）并稳妥送达。',
      }),
      overlimit_cmd_95n: translate({
        id: 'bimanualPlayground.presetHint.overlimit_cmd_95n',
        message:
          '指令内力高达 95 N，超过安全上限 60 N。零空间钳位护栏在全部 1250 拍内仅缩放 f_int 使峰值精确锁在 60.00 N，终点误差仍为 0。',
      }),
      overlimit_bias_2mm: translate({
        id: 'bimanualPlayground.presetHint.overlimit_bias_2mm',
        message:
          '向内 2 mm 标定偏差在刚性独立 PD（80000 N/m）下激发出 195.00 N 挤压尖峰；切换为“零空间钳位阻抗”立即可降至 35.90 N，终点偏移恰为 1.0 mm。',
      }),
      tensile_separation: translate({
        id: 'bimanualPlayground.presetHint.tensile_separation',
        message:
          '零预紧力叠加向外 2 mm 偏差导致单侧受拉（f_n < 0），平垫立即分离（util = ∞），箱体在第 14 拍滑移超限掉落。',
      }),
      disturbance_recovery: translate({
        id: 'bimanualPlayground.presetHint.disturbance_recovery',
        message:
          '0.5–0.8 s 注入 (0, 10, -6) N 与 0.8 N·m 扰动并叠加 (-2, 2, -1) mm 阶跃偏移。切换为“刚性独立 PD”可对比 194.31 N 尖峰与柔顺退让吸收（35.93 N）。',
      }),
    } satisfies Record<ScenarioPresetId, string>,
  };
}
