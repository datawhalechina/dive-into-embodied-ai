import {translate} from '@docusaurus/Translate';
import type {FeasibilityReason, MaskMode, PresetId, ScenarioId} from './simulation';

export function actionChunkingPlaygroundText() {
  return {
    eyebrow: translate({
      id: 'actionChunkingPlayground.eyebrow',
      message: '交互式 50 Hz 轨迹平滑演示台 · 闭式双峰 Rectified Flow 代理模型',
    }),
    title: translate({
      id: 'actionChunkingPlayground.title',
      message: 'Action Chunking 与 RTC（实时分块引导）轨迹平滑对比演示台',
    }),
    disclaimer: translate({
      id: 'actionChunkingPlayground.disclaimer',
      message:
        '声明：本组件在浏览器内以纯 TypeScript 和固定种子 PRNG 运行 50 Hz（Δt = 20 ms，共 80 步）闭式双峰高斯混合流匹配教学代理模型与解析 VJP，严格对齐第 6 章 §5 与第 10 章 §1.1/§3.2–§3.4/§4.2 索引及权重公式；它绝非真实 π₀.₅ 权重、学习型 VLA 策略输出或 GPU 推理延迟基准。',
    }),
    controlsRegionLabel: translate({
      id: 'actionChunkingPlayground.controlsRegionLabel',
      message: '预设场景与播放控制',
    }),
    presetsLabel: translate({
      id: 'actionChunkingPlayground.presetsLabel',
      message: '一键教学预设',
    }),
    play: translate({id: 'actionChunkingPlayground.play', message: '播放游标'}),
    pause: translate({id: 'actionChunkingPlayground.pause', message: '暂停'}),
    stepForward: translate({
      id: 'actionChunkingPlayground.stepForward',
      message: '单步 +20 ms',
    }),
    resetPreset: translate({
      id: 'actionChunkingPlayground.resetPreset',
      message: '重置预设',
    }),
    badgeFeasible: translate({
      id: 'actionChunkingPlayground.badgeFeasible',
      message: '满足 d ≤ H − s',
    }),
    badgeInfeasible: translate({
      id: 'actionChunkingPlayground.badgeInfeasible',
      message: '超截止期 · 零阶保持',
    }),
    alertHeading: translate({
      id: 'actionChunkingPlayground.alertHeading',
      message: '触发欠载 / 超截止期告警（已执行显式零阶保持 ZOH）',
    }),
    alertReasons: {
      ok: translate({
        id: 'actionChunkingPlayground.feasibility.ok',
        message: '所有分块均可在当前 chunk 耗尽前原子替换，无零阶保持欠载。',
      }),
      s_ge_h: translate({
        id: 'actionChunkingPlayground.feasibility.s_ge_h',
        message:
          '重规划周期 s ≥ H：当前 chunk 尚未触发下一次推理即已耗尽，尾部强制零阶保持（ZOH）。',
      }),
      d_ge_h: translate({
        id: 'actionChunkingPlayground.feasibility.d_ge_h',
        message:
          '推理延迟 d ≥ H：新 chunk 到达时索引 d 已超出长度 H，新块本身也处于过期状态。',
      }),
      d_gt_h_minus_s: translate({
        id: 'actionChunkingPlayground.feasibility.d_gt_h_minus_s',
        message:
          '推理延迟 d > H − s：新 chunk 抵达前已承诺前缀耗尽，缺口步强制执行零阶保持并标记越界填充。',
      }),
      single_worker_second_cycle_underrun: translate({
        id: 'actionChunkingPlayground.feasibility.single_worker_second_cycle_underrun',
        message:
          '单推理线程模式下 d > s 导致实际步长升至 s_eff = max(s, d) = d，且 2d > H 使后续周期触发欠载。',
      }),
    } satisfies Record<FeasibilityReason, string>,
    paramsHeading: translate({
      id: 'actionChunkingPlayground.paramsHeading',
      message: '时序与引导参数',
    }),
    scenarioLabel: translate({
      id: 'actionChunkingPlayground.scenarioLabel',
      message: '动作分布场景',
    }),
    scenarios: {
      bifurcation: translate({
        id: 'actionChunkingPlayground.scenario.bifurcation',
        message: '双峰避障分叉',
      }),
      unimodal: translate({
        id: 'actionChunkingPlayground.scenario.unimodal',
        message: '单峰跟踪漂移',
      }),
    } satisfies Record<ScenarioId, string>,
    maskModeLabel: translate({
      id: 'actionChunkingPlayground.maskModeLabel',
      message: 'RTC 掩码形式',
    }),
    maskModes: {
      soft: translate({
        id: 'actionChunkingPlayground.maskMode.soft',
        message: 'Soft Mask（软衰减）',
      }),
      hard: translate({
        id: 'actionChunkingPlayground.maskMode.hard',
        message: 'Hard Mask（硬前缀）',
      }),
    } satisfies Record<MaskMode, string>,
    delayLabel: translate({
      id: 'actionChunkingPlayground.delayLabel',
      message: '推理延迟 d（步）',
    }),
    horizonLabel: translate({
      id: 'actionChunkingPlayground.horizonLabel',
      message: '分块长度 H（步）',
    }),
    execHorizonLabel: translate({
      id: 'actionChunkingPlayground.execHorizonLabel',
      message: '重规划周期 s（步）',
    }),
    betaLabel: translate({
      id: 'actionChunkingPlayground.betaLabel',
      message: '引导上限 β（默认 5）',
    }),
    teDecayLabel: translate({
      id: 'actionChunkingPlayground.teDecayLabel',
      message: 'TE 衰减系数 m（默认 0.20）',
    }),
    schedulerNote: translate({
      id: 'actionChunkingPlayground.schedulerNote',
      message:
        '索引契约对齐第 10 章 §4.2 单线程 InferenceLoop：tStart 触发推理并取 A_prev = A_cur[s_eff:]（右补齐至 H），于 tAvail = tStart + d 原子替换；首块 k = 1 仍按配置 s 触发，当 d > s 时稳态分块（k ≥ 2）实际步长升至 s_eff = max(s, d)。',
    }),
    kpiFeasibility: translate({
      id: 'actionChunkingPlayground.kpiFeasibility',
      message: '可行性 / 余量 H − s',
    }),
    kpiFreezeRatio: translate({
      id: 'actionChunkingPlayground.kpiFreezeRatio',
      message: '冻结比 d / H（有效 s_eff）',
    }),
    kpiPeakAccel: translate({
      id: 'actionChunkingPlayground.kpiPeakAccel',
      message: '峰值加速度 max |Δ²y|（朴素/TE/RTC）',
    }),
    kpiSeamJump: translate({
      id: 'actionChunkingPlayground.kpiSeamJump',
      message: '最大接缝跳变 max |Δy|（朴素/TE/RTC）',
    }),
    kpiObstacle: translate({
      id: 'actionChunkingPlayground.kpiObstacle',
      message: '障碍穿透步数 |y| < 0.35',
    }),
    kpiObstacleNa: translate({
      id: 'actionChunkingPlayground.kpiObstacleNa',
      message: '单峰无障碍带',
    }),
    kpiUnderrun: translate({
      id: 'actionChunkingPlayground.kpiUnderrun',
      message: '欠载 / ZOH 步数（RTC / TE）',
    }),
    trajHeading: translate({
      id: 'actionChunkingPlayground.trajHeading',
      message: '50 Hz 轨迹位置对比（归一化坐标 y）',
    }),
    trajAriaLabel: translate({
      id: 'actionChunkingPlayground.trajAriaLabel',
      message:
        '50 Hz 动作轨迹位置对比曲线：包含朴素异步硬切虚线、Temporal Ensembling 点划线及中央障碍穿透标记、以及 5 步 RTC 引导补全实线',
    }),
    trajHint: translate({
      id: 'actionChunkingPlayground.trajHint',
      message: '点击曲线区域任意位置或拖动游标滑块，可同步检视该控制步的三种策略输出与加速度。',
    }),
    accelHeading: translate({
      id: 'actionChunkingPlayground.accelHeading',
      message: '二阶差分加速度冲击曲线（Δ²y(t) = y(t+1) − 2y(t) + y(t−1)）',
    }),
    accelAriaLabel: translate({
      id: 'actionChunkingPlayground.accelAriaLabel',
      message:
        '同步时间轴上的二阶差分加速度冲击曲线，直观展示朴素异步接缝尖峰与 RTC 引导平滑后的峰值抑制',
    }),
    weightsHeading: translate({
      id: 'actionChunkingPlayground.weightsHeading',
      message: 'RTC 稳态掩码权重 W_i 三分区分布（按 s_eff，i = 0…H − 1）',
    }),
    weightsAriaLabel: translate({
      id: 'actionChunkingPlayground.weightsAriaLabel',
      message:
        '按稳态步长 s_eff = max(s, d) 计算的 RTC 权重条形图（首块 k = 1 仍按配置 s 触发），区分冻结前缀区、Soft Mask 指数衰减区、自由生成区以及超截止期时的右补齐越界区',
    }),
    obstacleLabel: translate({
      id: 'actionChunkingPlayground.obstacleLabel',
      message: '障碍带 |y| < 0.35',
    }),
    legendNaive: translate({
      id: 'actionChunkingPlayground.legendNaive',
      message: '朴素异步硬切（虚线）',
    }),
    legendTe: translate({
      id: 'actionChunkingPlayground.legendTe',
      message: 'TE 指数平均（点划线）',
    }),
    legendRtc: translate({
      id: 'actionChunkingPlayground.legendRtc',
      message: '5 步 RTC 引导（实线）',
    }),
    legendZoh: translate({
      id: 'actionChunkingPlayground.legendZoh',
      message: 'ZOH 欠载保持区',
    }),
    legendObstacleHit: translate({
      id: 'actionChunkingPlayground.legendObstacleHit',
      message: 'TE 穿障点',
    }),
    weightFrozen: translate({
      id: 'actionChunkingPlayground.weightFrozen',
      message: '冻结前缀 (i < d)',
    }),
    weightSoft: translate({
      id: 'actionChunkingPlayground.weightSoft',
      message: 'Soft 衰减 (d ≤ i < H − s_eff)',
    }),
    weightFree: translate({
      id: 'actionChunkingPlayground.weightFree',
      message: '自由生成 (i ≥ H − s_eff)',
    }),
    weightOverflow: translate({
      id: 'actionChunkingPlayground.weightOverflow',
      message: '右补齐越界 (H − s_eff ≤ i < d)',
    }),
    cursorLabel: translate({
      id: 'actionChunkingPlayground.cursorLabel',
      message: '检视控制步 t（20 ms / 步）',
    }),
    snapStep: translate({
      id: 'actionChunkingPlayground.snapStep',
      message: '控制步 / 时刻',
    }),
    snapZone: translate({
      id: 'actionChunkingPlayground.snapZone',
      message: '时序区间状态',
    }),
    snapNaive: translate({
      id: 'actionChunkingPlayground.snapNaive',
      message: '朴素 y / Δ²y',
    }),
    snapTe: translate({
      id: 'actionChunkingPlayground.snapTe',
      message: 'TE y / 候选数',
    }),
    snapRtc: translate({
      id: 'actionChunkingPlayground.snapRtc',
      message: 'RTC y / Δ²y',
    }),
    snapChunk: translate({
      id: 'actionChunkingPlayground.snapChunk',
      message: '当前激活 Chunk',
    }),
    zoneNormal: translate({
      id: 'actionChunkingPlayground.zoneNormal',
      message: '常规执行',
    }),
    zonePrefix: translate({
      id: 'actionChunkingPlayground.zonePrefix',
      message: '已承诺前缀 [s, s+d)',
    }),
    zoneZoh: translate({
      id: 'actionChunkingPlayground.zoneZoh',
      message: '欠载零阶保持 ZOH',
    }),
    tableHeading: translate({
      id: 'actionChunkingPlayground.tableHeading',
      message: 'Chunk 异步调度与引导审计表',
    }),
    colChunkId: translate({id: 'actionChunkingPlayground.colChunkId', message: 'Chunk k'}),
    colStartAvail: translate({
      id: 'actionChunkingPlayground.colStartAvail',
      message: 'tStart → tAvail',
    }),
    colStride: translate({id: 'actionChunkingPlayground.colStride', message: 's_eff'}),
    colOverlapPad: translate({
      id: 'actionChunkingPlayground.colOverlapPad',
      message: '有效重叠 / 补齐',
    }),
    colModes: translate({
      id: 'actionChunkingPlayground.colModes',
      message: '先验偏好 / RTC 终态',
    }),
    colProbPlus: translate({
      id: 'actionChunkingPlayground.colProbPlus',
      message: '末步 p_+',
    }),
    colStatus: translate({
      id: 'actionChunkingPlayground.colStatus',
      message: '交付状态',
    }),
    modePlus: translate({id: 'actionChunkingPlayground.modePlus', message: '上绕 +y'}),
    modeMinus: translate({id: 'actionChunkingPlayground.modeMinus', message: '下绕 −y'}),
    modeUnimodal: translate({
      id: 'actionChunkingPlayground.modeUnimodal',
      message: '单峰',
    }),
    statusOnTime: translate({
      id: 'actionChunkingPlayground.statusOnTime',
      message: '按期原子替换',
    }),
    statusUnderrun: translate({
      id: 'actionChunkingPlayground.statusUnderrun',
      message: '超期欠载（ZOH）',
    }),
    statusWarm: translate({
      id: 'actionChunkingPlayground.statusWarm',
      message: '初始热启动',
    }),
    presets: {
      steady_rtc: translate({
        id: 'actionChunkingPlayground.preset.steady_rtc',
        message: '稳态 RTC',
      }),
      high_delay: translate({
        id: 'actionChunkingPlayground.preset.high_delay',
        message: '高延迟',
      }),
      short_horizon_bifurcation: translate({
        id: 'actionChunkingPlayground.preset.short_horizon_bifurcation',
        message: '短视界双峰',
      }),
      deadline_miss: translate({
        id: 'actionChunkingPlayground.preset.deadline_miss',
        message: '超截止期',
      }),
      unimodal_jitter: translate({
        id: 'actionChunkingPlayground.preset.unimodal_jitter',
        message: '单峰抖动',
      }),
    } satisfies Record<PresetId, string>,
    presetHints: {
      steady_rtc: translate({
        id: 'actionChunkingPlayground.presetHint.steady_rtc',
        message:
          'H = 24、s = 8、d = 5（50 Hz 下推理延迟 100 ms，冻结比 20.8%）。满足 d ≤ H − s = 16，Soft Mask 显著压低接缝跳变与二阶差分尖峰，避免 TE 大面积均值穿障；可切换 Hard Mask 或将 β 拖至 0 观察无引导退化。',
      }),
      high_delay: translate({
        id: 'actionChunkingPlayground.presetHint.high_delay',
        message:
          'H = 24、s = 8、d = 12（冻结比升至 50%）。首块 k = 1 仍按配置 s = 8 触发；自稳态分块（k ≥ 2）起单线程实际执行步长升至 s_eff = max(s, d) = 12，W_i 图按 s_eff 绘制，Soft 衰减区被压至零，闭环修正空间显著收窄。',
      }),
      short_horizon_bifurcation: translate({
        id: 'actionChunkingPlayground.presetHint.short_horizon_bifurcation',
        message:
          'H = 20、s = 4、d = 2（高频重规划）。可切换 Soft Mask 与 Hard Mask 对比：硬前缀仅约束前 2 步时，新块尾部更容易受先验牵引漂向另一分支。',
      }),
      deadline_miss: translate({
        id: 'actionChunkingPlayground.presetHint.deadline_miss',
        message:
          'H = 16、s = 10、d = 9（d > H − s = 6）。新块抵达前旧块已耗尽，系统显式告警并在欠载窗口执行零阶保持（ZOH），同时在 W_i 图中标红越界填充步。',
      }),
      unimodal_jitter: translate({
        id: 'actionChunkingPlayground.presetHint.unimodal_jitter',
        message:
          'H = 20、s = 6、d = 4，切换为“单峰跟踪漂移”场景。无障碍分叉时，TE 的指数加权平均可有效抵消同刻估计抖动，解释了第 6 章 §5 中 TE 的适用前提。',
      }),
    } satisfies Record<PresetId, string>,
  };
}
