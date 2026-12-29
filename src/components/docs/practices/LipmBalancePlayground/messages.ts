import {translate} from '@docusaurus/Translate';
import type {
  ActiveStrategy,
  ControlMode,
  RobotPresetId,
  ScenarioPresetId,
  StanceMode,
} from './simulation';

export function lipmPlaygroundText() {
  return {
    eyebrow: translate({
      id: 'lipmPlayground.eyebrow',
      message: '交互式平衡动力学实验室 · 纯 TypeScript 精确 ZOH 代理',
    }),
    title: translate({
      id: 'lipmPlayground.title',
      message: '人形 LIPM / Capture Point 动态平衡与推力恢复实验室',
    }),
    disclaimer: translate({
      id: 'lipmPlayground.disclaimer',
      message:
        '声明：本组件在浏览器内以纯 TypeScript（零外部物理依赖）精确镜像本沙盒的二维常高 LIPM ZOH 解析积分、三级抗扰控制器、FIFO 延迟队列、Hopf 临界延迟与静摩擦锥圆盘判据。预设中仅 g1_scale.z_c = 0.78 m、microduck_scale.z_c = 0.115 m 与 microduck_scale.foot_x_min = -0.020 m 来自仓内文档与源码，其余为理想化示例参数，不替代 MuJoCo/Isaac Lab 多刚体接触仿真或真机标定。',
    }),
    controlsRegionLabel: translate({
      id: 'lipmPlayground.controlsRegionLabel',
      message: '场景预设与播放控制',
    }),
    presetsLabel: translate({
      id: 'lipmPlayground.presetsLabel',
      message: '典型场景预设',
    }),
    play: translate({id: 'lipmPlayground.play', message: '播放'}),
    pause: translate({id: 'lipmPlayground.pause', message: '暂停'}),
    stepForward: translate({
      id: 'lipmPlayground.stepForward',
      message: '单步 +0.02 s',
    }),
    resetScenario: translate({
      id: 'lipmPlayground.resetScenario',
      message: '重置场景',
    }),
    badgeRecovered: translate({
      id: 'lipmPlayground.badgeRecovered',
      message: '动态恢复',
    }),
    badgeFrictionWarn: translate({
      id: 'lipmPlayground.badgeFrictionWarn',
      message: '恢复 · 摩擦越界',
    }),
    badgeFallTilt: translate({
      id: 'lipmPlayground.badgeFallTilt',
      message: '跌倒 · 倾角超限',
    }),
    badgeFallSlip: translate({
      id: 'lipmPlayground.badgeFallSlip',
      message: '跌倒 · 摩擦打滑',
    }),
    badgeNotSettled: translate({
      id: 'lipmPlayground.badgeNotSettled',
      message: '未在时长内收敛',
    }),
    paramsHeading: translate({
      id: 'lipmPlayground.paramsHeading',
      message: '机器人、控制器与推力参数',
    }),
    robotLabel: translate({
      id: 'lipmPlayground.robotLabel',
      message: '机器人尺度预设',
    }),
    robotOptions: {
      g1_scale: translate({
        id: 'lipmPlayground.robot.g1_scale',
        message: 'g1_scale (0.78 m)',
      }),
      microduck_scale: translate({
        id: 'lipmPlayground.robot.microduck_scale',
        message: 'microduck_scale (0.115 m)',
      }),
    } satisfies Record<RobotPresetId, string>,
    modeLabel: translate({
      id: 'lipmPlayground.modeLabel',
      message: '抗扰控制层级',
    }),
    modeOptions: {
      ankle: translate({
        id: 'lipmPlayground.mode.ankle',
        message: '踝策略',
      }),
      hip_cmp: translate({
        id: 'lipmPlayground.mode.hip_cmp',
        message: '有界 CMP',
      }),
      stepping: translate({
        id: 'lipmPlayground.mode.stepping',
        message: '多步捕获',
      }),
    } satisfies Record<ControlMode, string>,
    stanceLabel: translate({
      id: 'lipmPlayground.stanceLabel',
      message: '初始支撑模式',
    }),
    stanceOptions: {
      single: translate({
        id: 'lipmPlayground.stance.single',
        message: '单脚支撑',
      }),
      double: translate({
        id: 'lipmPlayground.stance.double',
        message: '双脚支撑',
      }),
    } satisfies Record<StanceMode, string>,
    zCLabel: translate({
      id: 'lipmPlayground.zCLabel',
      message: '质心高度 z_c (m)',
    }),
    pushDvLabel: translate({
      id: 'lipmPlayground.pushDvLabel',
      message: '推力冲量 |Δv| (m/s)',
    }),
    pushAngleLabel: translate({
      id: 'lipmPlayground.pushAngleLabel',
      message: '推力方向角 θ (°)',
    }),
    pushDurationLabel: translate({
      id: 'lipmPlayground.pushDurationLabel',
      message: '脉冲持续时长 (ms)',
    }),
    impulseTag: translate({
      id: 'lipmPlayground.impulseTag',
      message: '瞬时冲量',
    }),
    maxStepLengthLabel: translate({
      id: 'lipmPlayground.maxStepLengthLabel',
      message: '最大步幅 max_step_length (m)',
    }),
    maxStepsLabel: translate({
      id: 'lipmPlayground.maxStepsLabel',
      message: '最大允许步数 max_steps',
    }),
    delayLabel: translate({
      id: 'lipmPlayground.delayLabel',
      message: '观测延迟 τ_d (ms)',
    }),
    dcmGainLabel: translate({
      id: 'lipmPlayground.dcmGainLabel',
      message: 'DCM 反馈增益 k_p',
    }),
    muLabel: translate({
      id: 'lipmPlayground.muLabel',
      message: '静摩擦系数 μ',
    }),
    slipCausesFallToggle: translate({
      id: 'lipmPlayground.slipCausesFallToggle',
      message: 'slip_causes_fall（首次打滑立即中止跌倒）',
    }),
    referenceNote: translate({
      id: 'lipmPlayground.referenceNote',
      message:
        '参考口径提示：双脚支撑初始横向半宽为 w_nom / 2 + foot_y_half（区别于 Python 闭式接口的单脚支撑基准 foot_y_half）；前后矢状面方向单/双支撑同以足底脚跟或脚趾边缘为准。',
    }),
    angleHint: translate({
      id: 'lipmPlayground.angleHint',
      message: '0° 为前向 +x，90° 为左向 +y，±180° 为后向 -x，-90° 为右向 -y。',
    }),
    alertTiltTitle: translate({
      id: 'lipmPlayground.alertTiltTitle',
      message: '倾角超限跌倒告警：',
    }),
    alertTiltBody: translate({
      id: 'lipmPlayground.alertTiltBody',
      message: '质心相对当前支撑脚偏移突破 45° 倾角圆边界，仿真提前终止。',
    }),
    alertSlipTitle: translate({
      id: 'lipmPlayground.alertSlipTitle',
      message: '摩擦打滑中止告警：',
    }),
    alertSlipBody: translate({
      id: 'lipmPlayground.alertSlipBody',
      message: '所需水平地面反作用力刺穿库仑静摩擦锥圆盘，触发打滑中止。',
    }),
    alertFrictionTitle: translate({
      id: 'lipmPlayground.alertFrictionTitle',
      message: '静摩擦锥越界预警（诊断模式）：',
    }),
    alertFrictionBody: translate({
      id: 'lipmPlayground.alertFrictionBody',
      message: '控制器要求的 CMP 位于真圆形摩擦锥圆盘之外；若开启打滑中止开关将直接判摔。',
    }),
    alertHopfTitle: translate({
      id: 'lipmPlayground.alertHopfTitle',
      message: 'Hopf 延迟失稳预警：',
    }),
    alertHopfBody: translate({
      id: 'lipmPlayground.alertHopfBody',
      message: '当前观测延迟已达到或超过线性比例反馈的 Hopf 临界延迟，微小扰动也会引发发散振荡。',
    }),
    kpiStatusLabel: translate({
      id: 'lipmPlayground.kpiStatusLabel',
      message: '仿真结果 / 步数',
    }),
    kpiStepsUnit: translate({
      id: 'lipmPlayground.kpiStepsUnit',
      message: '步',
    }),
    kpiMinWidthPrefix: translate({
      id: 'lipmPlayground.kpiMinWidthPrefix',
      message: '最小步宽',
    }),
    kpiBoundLabel: translate({
      id: 'lipmPlayground.kpiBoundLabel',
      message: '闭式临界 |Δv| vs 当前',
    }),
    kpiBoundSingleRef: translate({
      id: 'lipmPlayground.kpiBoundSingleRef',
      message: '单脚参考',
    }),
    kpiBoundDoubleRef: translate({
      id: 'lipmPlayground.kpiBoundDoubleRef',
      message: '双脚包络',
    }),
    kpiBoundOblique: translate({
      id: 'lipmPlayground.kpiBoundOblique',
      message: '斜向射线近似',
    }),
    kpiHopfLabel: translate({
      id: 'lipmPlayground.kpiHopfLabel',
      message: 'Hopf 临界延迟 τ_crit',
    }),
    kpiFrictionLabel: translate({
      id: 'lipmPlayground.kpiFrictionLabel',
      message: '峰值摩擦利用率 η_max',
    }),
    kpiViolTicksUnit: translate({
      id: 'lipmPlayground.kpiViolTicksUnit',
      message: '拍越界',
    }),
    kpiDcmLabel: translate({
      id: 'lipmPlayground.kpiDcmLabel',
      message: '峰值 DCM / 支撑边',
    }),
    kpiMomentumLabel: translate({
      id: 'lipmPlayground.kpiMomentumLabel',
      message: '峰值角动量 |L| 占比',
    }),
    topViewHeading: translate({
      id: 'lipmPlayground.topViewHeading',
      message: '等比例俯视 2D 平衡平面（+x 向前，+y 向左）',
    }),
    topViewBadge: translate({
      id: 'lipmPlayground.topViewBadge',
      message: 'SCALE_X = SCALE_Y',
    }),
    topViewAriaLabel: translate({
      id: 'lipmPlayground.topViewAriaLabel',
      message:
        '等比例俯视二维平衡平面图，显示支撑脚矩形、计划落脚框、防自碰最小步宽参考线、CoM 与 ICP 轨迹、ZMP/CoP 与 CMP 连线、真圆形静摩擦锥圆盘及 45° 倾角跌倒边界',
    }),
    sideViewHeading: translate({
      id: 'lipmPlayground.sideViewHeading',
      message: '矢状面侧视倒立摆（x-z 平面）',
    }),
    sideViewAriaLabel: translate({
      id: 'lipmPlayground.sideViewAriaLabel',
      message:
        '矢状面侧视倒立摆示意图，显示非对称脚跟脚趾支撑面、质心与推力箭头、摆动足抛物弧线以及 ZMP、CMP、ICP 的地面投影点',
    }),
    seriesHeading: translate({
      id: 'lipmPlayground.seriesHeading',
      message: '同步诊断时序图（点击拖动定位游标）',
    }),
    seriesAxisX: translate({
      id: 'lipmPlayground.seriesAxisX',
      message: '主推轴：矢状面 x (m)',
    }),
    seriesAxisY: translate({
      id: 'lipmPlayground.seriesAxisY',
      message: '主推轴：冠状面 y (m)',
    }),
    seriesSubUtil: translate({
      id: 'lipmPlayground.seriesSubUtil',
      message: '摩擦利用率 η 与角动量预算 |L|/L_max',
    }),
    seriesAriaLabel: translate({
      id: 'lipmPlayground.seriesAriaLabel',
      message:
        '同步时序曲线图，上方展示主推轴上的 CoM、ICP、CoP 与 CMP 轨迹及支撑边界，下方展示摩擦利用率 η 与归一化角动量预算',
    }),
    cursorLabel: translate({
      id: 'lipmPlayground.cursorLabel',
      message: '时间游标检视 (s)',
    }),
    snapTime: translate({id: 'lipmPlayground.snapTime', message: '时刻 / 策略'}),
    snapCom: translate({id: 'lipmPlayground.snapCom', message: 'CoM (x, y)'}),
    snapDcm: translate({id: 'lipmPlayground.snapDcm', message: 'ICP (ξx, ξy)'}),
    snapCop: translate({id: 'lipmPlayground.snapCop', message: 'CoP / CMP'}),
    snapFriction: translate({
      id: 'lipmPlayground.snapFriction',
      message: '摩擦利用率 η',
    }),
    snapMomentum: translate({
      id: 'lipmPlayground.snapMomentum',
      message: '角动量 (Lx, Ly)',
    }),
    legendSupport: translate({
      id: 'lipmPlayground.legendSupport',
      message: '当前支撑脚',
    }),
    legendTarget: translate({
      id: 'lipmPlayground.legendTarget',
      message: '计划落脚框',
    }),
    legendGuard: translate({
      id: 'lipmPlayground.legendGuard',
      message: '防自碰线',
    }),
    legendCom: translate({
      id: 'lipmPlayground.legendCom',
      message: 'CoM 轨迹',
    }),
    legendDcm: translate({
      id: 'lipmPlayground.legendDcm',
      message: 'ICP/DCM 轨迹',
    }),
    legendCop: translate({
      id: 'lipmPlayground.legendCop',
      message: 'ZMP/CoP',
    }),
    legendCmp: translate({
      id: 'lipmPlayground.legendCmp',
      message: 'CMP（力矩枢轴）',
    }),
    legendFrictionDisk: translate({
      id: 'lipmPlayground.legendFrictionDisk',
      message: '静摩擦锥圆盘 μ·z_c',
    }),
    legendFallCircle: translate({
      id: 'lipmPlayground.legendFallCircle',
      message: '45° 倾角跌倒圆',
    }),
    legendSwingArc: translate({
      id: 'lipmPlayground.legendSwingArc',
      message: '摆动足弧线',
    }),
    legendPush: translate({
      id: 'lipmPlayground.legendPush',
      message: '外力 / 冲量箭头',
    }),
    legendUtil: translate({
      id: 'lipmPlayground.legendUtil',
      message: '摩擦利用率 η',
    }),
    legendMomentum: translate({
      id: 'lipmPlayground.legendMomentum',
      message: '角动量占比 |L|/L_max',
    }),
    legendSwingShade: translate({
      id: 'lipmPlayground.legendSwingShade',
      message: '摆动相区间',
    }),
    svgTagHeel: translate({
      id: 'lipmPlayground.svgTagHeel',
      message: '脚跟',
    }),
    svgTagToe: translate({
      id: 'lipmPlayground.svgTagToe',
      message: '脚趾',
    }),
    svgTagAnkle: translate({
      id: 'lipmPlayground.svgTagAnkle',
      message: '踝',
    }),
    svgTagLimit: translate({
      id: 'lipmPlayground.svgTagLimit',
      message: 'η=1.0',
    }),
    svgTagFwd: translate({
      id: 'lipmPlayground.svgTagFwd',
      message: '+x 前',
    }),
    svgTagLeft: translate({
      id: 'lipmPlayground.svgTagLeft',
      message: '+y 左',
    }),
    strategies: {
      ankle: translate({
        id: 'lipmPlayground.strategy.ankle',
        message: '踝策略',
      }),
      hip_cmp: translate({
        id: 'lipmPlayground.strategy.hip_cmp',
        message: '有界 CMP',
      }),
      stepping: translate({
        id: 'lipmPlayground.strategy.stepping',
        message: '迈步捕获',
      }),
    } satisfies Record<ActiveStrategy, string>,
    presets: {
      g1_ankle_fwd_ok: translate({
        id: 'lipmPlayground.preset.g1_ankle_fwd_ok',
        message: 'G1 踝前推恢复',
      }),
      g1_ankle_fwd_fail: translate({
        id: 'lipmPlayground.preset.g1_ankle_fwd_fail',
        message: 'G1 踝前推失稳',
      }),
      g1_ankle_bwd_fail: translate({
        id: 'lipmPlayground.preset.g1_ankle_bwd_fail',
        message: 'G1 踝后推失稳',
      }),
      g1_cmp_fwd_ok: translate({
        id: 'lipmPlayground.preset.g1_cmp_fwd_ok',
        message: 'G1 有界 CMP 恢复',
      }),
      g1_step1_fwd_ok: translate({
        id: 'lipmPlayground.preset.g1_step1_fwd_ok',
        message: 'G1 1 步捕获',
      }),
      g1_step2_fwd_ok: translate({
        id: 'lipmPlayground.preset.g1_step2_fwd_ok',
        message: 'G1 2 步捕获',
      }),
      g1_step3_fwd_fail: translate({
        id: 'lipmPlayground.preset.g1_step3_fwd_fail',
        message: 'G1 3 步超限跌倒',
      }),
      g1_single_lat_step: translate({
        id: 'lipmPlayground.preset.g1_single_lat_step',
        message: 'G1 单脚侧推迈步',
      }),
      g1_force_pulse_ok: translate({
        id: 'lipmPlayground.preset.g1_force_pulse_ok',
        message: 'G1 50 ms 力脉冲',
      }),
      g1_low_mu_violation: translate({
        id: 'lipmPlayground.preset.g1_low_mu_violation',
        message: 'G1 低摩擦预警',
      }),
      microduck_bwd_fail: translate({
        id: 'lipmPlayground.preset.microduck_bwd_fail',
        message: 'MicroDuck 后推失稳',
      }),
      microduck_step_ok: translate({
        id: 'lipmPlayground.preset.microduck_step_ok',
        message: 'MicroDuck 迈步恢复',
      }),
      microduck_hopf_80ms: translate({
        id: 'lipmPlayground.preset.microduck_hopf_80ms',
        message: 'MicroDuck 80 ms Hopf',
      }),
    } satisfies Record<ScenarioPresetId, string>,
    presetHints: {
      g1_ankle_fwd_ok: translate({
        id: 'lipmPlayground.presetHint.g1_ankle_fwd_ok',
        message:
          'G1 单脚支撑前向冲量 0.40 m/s（低于闭式极限 0.461 m/s），仅靠踝策略移动 CoP 即可收敛。',
      }),
      g1_ankle_fwd_fail: translate({
        id: 'lipmPlayground.presetHint.g1_ankle_fwd_fail',
        message:
          '前向冲量增至 0.50 m/s，初始 DCM 越过 0.130 m 脚趾边缘；纯踝策略饱和后倾覆。',
      }),
      g1_ankle_bwd_fail: translate({
        id: 'lipmPlayground.presetHint.g1_ankle_bwd_fail',
        message:
          '后向脚跟仅 -0.070 m（前向脚趾 +0.130 m），因此 -0.28 m/s 即突破后向极限 -0.248 m/s 而后仰跌倒。',
      }),
      g1_cmp_fwd_ok: translate({
        id: 'lipmPlayground.presetHint.g1_cmp_fwd_ok',
        message:
          '0.70 m/s 远超纯踝极限，启用有界角动量 CMP 后将虚拟支点外移至足前，拉回 DCM 并在足内平滑卸载角动量。',
      }),
      g1_step1_fwd_ok: translate({
        id: 'lipmPlayground.presetHint.g1_step1_fwd_ok',
        message:
          '双脚支撑前推 0.95 m/s，外推摆动时长 0.30 s 后的落脚点并保持步宽不低于 0.12 m，1 步即可捕获。',
      }),
      g1_step2_fwd_ok: translate({
        id: 'lipmPlayground.presetHint.g1_step2_fwd_ok',
        message:
          '前推 1.15 m/s 介于 1 步（1.012 m/s）与 2 步（1.202 m/s）闭式界之间，连续迈出 2 步并严守防自碰最小步宽。',
      }),
      g1_step3_fwd_fail: translate({
        id: 'lipmPlayground.presetHint.g1_step3_fwd_fail',
        message:
          '前推 1.40 m/s 突破 3 步有限步幅可捕获上界，即便迈满 3 步仍触发 45° 倾角跌倒。',
      }),
      g1_single_lat_step: translate({
        id: 'lipmPlayground.presetHint.g1_single_lat_step',
        message:
          '单脚支撑（右脚）受 +y 左侧推力 0.55 m/s，左脚向外跨出 1 步（观测步宽 0.364 m ≥ 0.12 m）完成捕获。',
      }),
      g1_force_pulse_ok: translate({
        id: 'lipmPlayground.presetHint.g1_force_pulse_ok',
        message:
          '等动量 0.90 m/s 分布在 50 ms 恒力脉冲内：因迈步触发时外力仍在持续推高捕获点，需要 2 步才能稳住。',
      }),
      g1_low_mu_violation: translate({
        id: 'lipmPlayground.presetHint.g1_low_mu_violation',
        message:
          '将摩擦系数 μ 降至 0.15，诊断模式仍判定姿态恢复，但红色圆盘显示 CMP 曾短暂刺穿静摩擦锥（利用率 1.111）。',
      }),
      microduck_bwd_fail: translate({
        id: 'lipmPlayground.presetHint.microduck_bwd_fail',
        message:
          'MicroDuck 脚跟仅在踝轴后方 20 mm（仓内源码真实约束），-0.22 m/s 即突破后向极限 -0.185 m/s。',
      }),
      microduck_step_ok: translate({
        id: 'lipmPlayground.presetHint.microduck_step_ok',
        message:
          'MicroDuck 固有频率 ω₀ ≈ 9.24 rad/s（约为 G1 的 2.6 倍），0.45 m/s 前推在 1 步（0.16 s 摆动）内快速捕获。',
      }),
      microduck_hopf_80ms: translate({
        id: 'lipmPlayground.presetHint.microduck_hopf_80ms',
        message:
          '相同 80 ms 延迟已超过 MicroDuck 在 k_p = 1.5 下的 Hopf 临界界 54.8 ms，即使 0.05 m/s 微扰也会振荡摔倒；试着把 k_p 降到 0.5。',
      }),
    } satisfies Record<ScenarioPresetId, string>,
  };
}
