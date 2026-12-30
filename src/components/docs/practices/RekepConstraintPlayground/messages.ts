import {translate} from '@docusaurus/Translate';
import type {PresetId, SolveStatus} from './simulation';

export function rekepPlaygroundText() {
  return {
    eyebrow: translate({
      id: 'rekepConstraintPlayground.eyebrow',
      message: '交互式 ReKep 2D 约束优化演示台 · 纯 TypeScript 阻尼 LM 代理',
    }),
    title: translate({
      id: 'rekepConstraintPlayground.title',
      message: 'ReKep 风格 2D 关系关键点约束优化与绕障演示台',
    }),
    disclaimer: translate({
      id: 'rekepConstraintPlayground.disclaimer',
      message:
        '声明：本组件在浏览器内以纯 TypeScript（零外部依赖）1:1 镜像本沙盒的 geometry.py、constraints.py、optimizer.py 与 run_sandbox.py。全部工作空间边界、茶壶关键点偏移、障碍半径、安全裕度与求解容差均为教学理想化示例参数（非真机标定值），并非原论文 3D SE(3) DINOv2 / VLM / Dual Annealing / SLSQP / OmniGibson 复现。',
    }),
    controlsRegionLabel: translate({
      id: 'rekepConstraintPlayground.controlsRegionLabel',
      message: '教学预设与优化快照回放控制',
    }),
    presetsLabel: translate({
      id: 'rekepConstraintPlayground.presetsLabel',
      message: '4 组可复现教学预设',
    }),
    presets: {
      nominal: translate({
        id: 'rekepConstraintPlayground.preset.nominal',
        message: '常规绕低障 nominal',
      }),
      detour: translate({
        id: 'rekepConstraintPlayground.preset.detour',
        message: '高花瓶绕障 detour',
      }),
      'conflict-obstacle': translate({
        id: 'rekepConstraintPlayground.preset.conflictObstacle',
        message: '目标入障 conflict-obstacle',
      }),
      'conflict-contradiction': translate({
        id: 'rekepConstraintPlayground.preset.conflictContradiction',
        message: '双杯互斥 conflict-contradiction',
      }),
    } satisfies Record<PresetId, string>,
    presetHints: {
      nominal: translate({
        id: 'rekepConstraintPlayground.presetHint.nominal',
        message:
          '低矮花瓶位于直连弦下方，multi_init 选中 straight 初值仅 1 轮即收敛（max_viol = -5.99e-02）。可尝试上移障碍 y 或增大半径观察绕障与拒收。',
      }),
      detour: translate({
        id: 'rekepConstraintPlayground.presetHint.detour',
        message:
          '高花瓶正挡在直连弦上（禁入半径 0.105 m）。关闭“段中点防隧穿约束”即可在线复现弦弓形切入障碍导致的 INFEASIBLE_CONFLICT 拒收（straight_only 2.5021e-03，multi_init 2.4306e-03）。',
      }),
      'conflict-obstacle': translate({
        id: 'rekepConstraintPlayground.presetHint.conflictObstacle',
        message:
          '子目标壶嘴对准点恰与禁入圆盘圆心重合，两侧硬约束对称停在理论下界 (0.12 - 0.01)/2 = 0.0550，求解器拒收并强制返回 pose = None。试着移开障碍 (x, y) 即可观察恢复收敛。',
      }),
      'conflict-contradiction': translate({
        id: 'rekepConstraintPlayground.presetHint.conflictContradiction',
        message:
          '本预设基线无障碍约束，仅同时要求壶嘴对准左侧杯口 (0.25, 0.26) 与右侧杯口 (0.60, 0.26)（间距 0.35 m，各容差 0.012 m），理论最小最大残差 0.1630，求解器准确判定 INFEASIBLE_CONFLICT 且 pose = None。',
      }),
    } satisfies Record<PresetId, string>,
    statusLabels: {
      CONVERGED: translate({
        id: 'rekepConstraintPlayground.status.converged',
        message: 'CONVERGED · 安全可执行',
      }),
      INFEASIBLE_CONFLICT: translate({
        id: 'rekepConstraintPlayground.status.infeasible',
        message: 'INFEASIBLE_CONFLICT · 已拒收',
      }),
      MAX_ITER_EXCEEDED: translate({
        id: 'rekepConstraintPlayground.status.maxIter',
        message: 'MAX_ITER_EXCEEDED · 已拒收',
      }),
      INVALID_INPUT_NAN: translate({
        id: 'rekepConstraintPlayground.status.invalidNan',
        message: 'INVALID_INPUT_NAN · 故障阻断',
      }),
    } satisfies Record<SolveStatus, string>,
    play: translate({id: 'rekepConstraintPlayground.play', message: '播放'}),
    pause: translate({id: 'rekepConstraintPlayground.pause', message: '暂停'}),
    prevStep: translate({
      id: 'rekepConstraintPlayground.prevStep',
      message: '上一步',
    }),
    nextStep: translate({
      id: 'rekepConstraintPlayground.nextStep',
      message: '下一步',
    }),
    resetScenario: translate({
      id: 'rekepConstraintPlayground.resetScenario',
      message: '重置预设',
    }),
    paramsHeading: translate({
      id: 'rekepConstraintPlayground.paramsHeading',
      message: '障碍参数与防隧穿消融',
    }),
    stageLabel: translate({
      id: 'rekepConstraintPlayground.stageLabel',
      message: '回放阶段',
    }),
    stageSubgoal: translate({
      id: 'rekepConstraintPlayground.stageSubgoal',
      message: '子目标 solve_subgoal',
    }),
    stagePath: translate({
      id: 'rekepConstraintPlayground.stagePath',
      message: '路径 solve_path',
    }),
    candidateLabel: translate({
      id: 'rekepConstraintPlayground.candidateLabel',
      message: '路径初始化方案对比',
    }),
    candidateMultiInit: translate({
      id: 'rekepConstraintPlayground.candidateMultiInit',
      message: '多初值 multi_init',
    }),
    candidateStraightOnly: translate({
      id: 'rekepConstraintPlayground.candidateStraightOnly',
      message: '仅直连 straight_only',
    }),
    obstacleDisabledNote: translate({
      id: 'rekepConstraintPlayground.obstacleDisabledNote',
      message:
        '提示：conflict-contradiction 基线不含障碍圆盘约束，以下障碍滑块已禁用；若需实验目标与障碍冲突，请切换至 conflict-obstacle 或 detour。',
    }),
    obstacleXLabel: translate({
      id: 'rekepConstraintPlayground.obstacleXLabel',
      message: '障碍圆心 x (m)',
    }),
    obstacleYLabel: translate({
      id: 'rekepConstraintPlayground.obstacleYLabel',
      message: '障碍圆心 y (m)',
    }),
    obstacleRadiusLabel: translate({
      id: 'rekepConstraintPlayground.obstacleRadiusLabel',
      message: '障碍半径 R (m)',
    }),
    safetyMarginLabel: translate({
      id: 'rekepConstraintPlayground.safetyMarginLabel',
      message: '安全裕度 m_safe (m)',
    }),
    keepoutSumPrefix: translate({
      id: 'rekepConstraintPlayground.keepoutSumPrefix',
      message: '有效禁入半径 R + m_safe',
    }),
    midpointToggle: translate({
      id: 'rekepConstraintPlayground.midpointToggle',
      message: '启用段中点防隧穿约束（s = 0.5）',
    }),
    midpointHintPath: translate({
      id: 'rekepConstraintPlayground.midpointHintPath',
      message:
        '关闭后将段中点残差切片与雅可比行置为非活跃，仅优化离散节点；终检仍按 segment_subsamples = 4 检测弦弓形隧穿。',
    }),
    midpointHintDisabled: translate({
      id: 'rekepConstraintPlayground.midpointHintDisabled',
      message:
        '当前预设为纯子目标求解（无 solve_path 阶段），段中点约束仅在路径优化阶段生效。',
    }),
    verdictSafeTitle: translate({
      id: 'rekepConstraintPlayground.verdictSafeTitle',
      message: 'safe_to_execute = True · 已放行可执行解',
    }),
    verdictSafeBody: translate({
      id: 'rekepConstraintPlayground.verdictSafeBody',
      message:
        '全部硬约束残差（含路径段子采样 s ∈ {0.25, 0.5, 0.75}）均满足 ≤ ε_feas = 1e-3，求解器返回有效位姿/轨迹。',
    }),
    verdictRejectTitle: translate({
      id: 'rekepConstraintPlayground.verdictRejectTitle',
      message: 'safe_to_execute = False · 严禁下发伪解',
    }),
    verdictRejectSubgoalNull: translate({
      id: 'rekepConstraintPlayground.verdictRejectSubgoalNull',
      message:
        '已强制返回 pose = None（无可执行子目标）。画布中虚线茶壶仅表示停滞点的诊断快照，绝不可发送给执行器。',
    }),
    verdictRejectPathEmpty: translate({
      id: 'rekepConstraintPlayground.verdictRejectPathEmpty',
      message:
        '已强制返回 trajectory = ()（无可执行轨迹）。画布中红色虚线与红点仅表示未通过子采样检验的诊断候选。',
    }),
    verdictRejectSubgoalBlocksPath: translate({
      id: 'rekepConstraintPlayground.verdictRejectSubgoalBlocksPath',
      message:
        '子目标不可行（pose = None），路径优化已前置阻断，未生成任何轨迹。',
    }),
    verdictConflictsLabel: translate({
      id: 'rekepConstraintPlayground.verdictConflictsLabel',
      message: '冲突硬约束（降序）',
    }),
    kpiStatusLabel: translate({
      id: 'rekepConstraintPlayground.kpiStatusLabel',
      message: '状态 / safe_to_execute',
    }),
    kpiInitLabel: translate({
      id: 'rekepConstraintPlayground.kpiInitLabel',
      message: '选中初值 / 评估数',
    }),
    kpiMaxViolLabel: translate({
      id: 'rekepConstraintPlayground.kpiMaxViolLabel',
      message: '最大硬违背（阈值 1e-3）',
    }),
    kpiGeomLabelPath: translate({
      id: 'rekepConstraintPlayground.kpiGeomLabelPath',
      message: '路径长 / 最小体距',
    }),
    kpiGeomLabelSubgoal: translate({
      id: 'rekepConstraintPlayground.kpiGeomLabelSubgoal',
      message: '下发位姿 pose',
    }),
    kpiIterLabel: translate({
      id: 'rekepConstraintPlayground.kpiIterLabel',
      message: '总迭代 / 当前阻尼 λ',
    }),
    kpiObjLabel: translate({
      id: 'rekepConstraintPlayground.kpiObjLabel',
      message: '当前快照目标值 J(q)',
    }),
    kpiNullLabel: translate({
      id: 'rekepConstraintPlayground.kpiNullLabel',
      message: 'None（已拒收）',
    }),
    kpiEmptyTrajLabel: translate({
      id: 'rekepConstraintPlayground.kpiEmptyTrajLabel',
      message: '()（已拒收）',
    }),
    kpiSubPrefix: translate({
      id: 'rekepConstraintPlayground.kpiSubPrefix',
      message: '要求 ≥',
    }),
    kpiSeedPrefix: translate({
      id: 'rekepConstraintPlayground.kpiSeedPrefix',
      message: 'seed #',
    }),
    sceneHeading: translate({
      id: 'rekepConstraintPlayground.sceneHeading',
      message: '2D SE(2) 桌面侧视关键点场景（等比例）',
    }),
    sceneBadge: translate({
      id: 'rekepConstraintPlayground.sceneBadge',
      message: 'DEFAULT_BOUNDS · 10 段路径',
    }),
    sceneAriaLabel: translate({
      id: 'rekepConstraintPlayground.sceneAriaLabel',
      message:
        '2D SE(2) 桌面侧视关键点约束场景，包含工作空间边界、茶壶刚体附着关键点连线、杯口目标与容差环、障碍圆盘本体与安全裕度虚线环、优化路径节点及弦隧穿高亮红点；点击或聚焦路径节点可查看位姿。',
    }),
    scrubberLabel: translate({
      id: 'rekepConstraintPlayground.scrubberLabel',
      message: '优化迭代快照回放',
    }),
    scrubberMeta: translate({
      id: 'rekepConstraintPlayground.scrubberMeta',
      message: '快照 {idx}/{total} · iter={iter} · J={obj} · λ={lam}',
    }),
    waypointInspectLabel: translate({
      id: 'rekepConstraintPlayground.waypointInspectLabel',
      message: '当前选中节点 q_{idx}：x={x} m，y={y} m，θ={theta} rad',
    }),
    waypointInspectHint: translate({
      id: 'rekepConstraintPlayground.waypointInspectHint',
      message: '点击或用键盘聚焦画布路径节点可查看单点坐标',
    }),
    svgTagStart: translate({
      id: 'rekepConstraintPlayground.svgTagStart',
      message: '起点 q₀',
    }),
    svgTagGoal: translate({
      id: 'rekepConstraintPlayground.svgTagGoal',
      message: '目标位姿',
    }),
    svgTagDiagnostic: translate({
      id: 'rekepConstraintPlayground.svgTagDiagnostic',
      message: '诊断快照（拒收）',
    }),
    svgTagCup: translate({
      id: 'rekepConstraintPlayground.svgTagCup',
      message: '杯口目标',
    }),
    svgTagCupLeft: translate({
      id: 'rekepConstraintPlayground.svgTagCupLeft',
      message: '左杯口',
    }),
    svgTagCupRight: translate({
      id: 'rekepConstraintPlayground.svgTagCupRight',
      message: '右杯口',
    }),
    svgTagObstacle: translate({
      id: 'rekepConstraintPlayground.svgTagObstacle',
      message: '禁入 R+m={req}m',
    }),
    svgTagTunnel: translate({
      id: 'rekepConstraintPlayground.svgTagTunnel',
      message: '弦隧穿 {count} 处',
    }),
    legendTeapot: translate({
      id: 'rekepConstraintPlayground.legendTeapot',
      message: '刚体茶壶（body-spout-top）',
    }),
    legendSafePath: translate({
      id: 'rekepConstraintPlayground.legendSafePath',
      message: '可执行轨迹',
    }),
    legendDiagPath: translate({
      id: 'rekepConstraintPlayground.legendDiagPath',
      message: '诊断轨迹（已拒收）',
    }),
    legendStraightRef: translate({
      id: 'rekepConstraintPlayground.legendStraightRef',
      message: '直连参考 / 对照弦',
    }),
    legendObstacle: translate({
      id: 'rekepConstraintPlayground.legendObstacle',
      message: '障碍本体 + m_safe 环',
    }),
    legendTunnel: translate({
      id: 'rekepConstraintPlayground.legendTunnel',
      message: '子采样隧穿违背点',
    }),
    costChartHeading: translate({
      id: 'rekepConstraintPlayground.costChartHeading',
      message: '目标函数收敛曲线 J(q)',
    }),
    costChartBadge: translate({
      id: 'rekepConstraintPlayground.costChartBadge',
      message: '对数纵轴 log₁₀',
    }),
    costChartAriaLabel: translate({
      id: 'rekepConstraintPlayground.costChartAriaLabel',
      message: '目标函数 J(q) 随优化迭代快照变化的对数收敛曲线及当前回放游标。',
    }),
    residualChartHeading: translate({
      id: 'rekepConstraintPlayground.residualChartHeading',
      message: '硬约束残差 c_k（≤ ε_feas）',
    }),
    residualChartBadge: translate({
      id: 'rekepConstraintPlayground.residualChartBadge',
      message: 'ε_feas = 1e-3',
    }),
    residualChartAriaLabel: translate({
      id: 'rekepConstraintPlayground.residualChartAriaLabel',
      message: '各硬约束当前最大残差条形图，标出 0 边界与 ε_feas = 1e-3 可行阈值线。',
    }),
    compareHeading: translate({
      id: 'rekepConstraintPlayground.compareHeading',
      message: 'straight_only vs multi_init 路径对照',
    }),
    compareColScheme: translate({
      id: 'rekepConstraintPlayground.compareColScheme',
      message: '方案',
    }),
    compareColStatus: translate({
      id: 'rekepConstraintPlayground.compareColStatus',
      message: '状态 / safe',
    }),
    compareColInit: translate({
      id: 'rekepConstraintPlayground.compareColInit',
      message: '选中初值',
    }),
    compareColLen: translate({
      id: 'rekepConstraintPlayground.compareColLen',
      message: '路径长度',
    }),
    compareColViol: translate({
      id: 'rekepConstraintPlayground.compareColViol',
      message: '最大硬违背',
    }),
    compareColObj: translate({
      id: 'rekepConstraintPlayground.compareColObj',
      message: '目标值 J',
    }),
    compareColIters: translate({
      id: 'rekepConstraintPlayground.compareColIters',
      message: '迭代',
    }),
    diagToggleTitle: translate({
      id: 'rekepConstraintPlayground.diagToggleTitle',
      message: '数值诊断表（残差明细、求解器配置与节点坐标）',
    }),
    diagToggleShow: translate({
      id: 'rekepConstraintPlayground.diagToggleShow',
      message: '展开诊断表',
    }),
    diagToggleHide: translate({
      id: 'rekepConstraintPlayground.diagToggleHide',
      message: '收起诊断表',
    }),
    diagIntro: translate({
      id: 'rekepConstraintPlayground.diagIntro',
      message:
        '展示当前快照下各硬约束残差、判定状态与 solver 配置参数；若存在弦隧穿或不可行冲突，按违背降序列出。',
    }),
    diagColConstraint: translate({
      id: 'rekepConstraintPlayground.diagColConstraint',
      message: '约束名',
    }),
    diagColKind: translate({
      id: 'rekepConstraintPlayground.diagColKind',
      message: '类别',
    }),
    diagColNode: translate({
      id: 'rekepConstraintPlayground.diagColNode',
      message: '最差节点',
    }),
    diagColResidual: translate({
      id: 'rekepConstraintPlayground.diagColResidual',
      message: '残差 c_k',
    }),
    diagColVerdict: translate({
      id: 'rekepConstraintPlayground.diagColVerdict',
      message: '判定（ε=1e-3）',
    }),
    diagPass: translate({
      id: 'rekepConstraintPlayground.diagPass',
      message: '满足',
    }),
    diagFail: translate({
      id: 'rekepConstraintPlayground.diagFail',
      message: '越界冲突',
    }),
    diagReasonPrefix: translate({
      id: 'rekepConstraintPlayground.diagReasonPrefix',
      message: '停机诊断',
    }),
    diagWaypointsTitle: translate({
      id: 'rekepConstraintPlayground.diagWaypointsTitle',
      message: '当前快照路径节点 q₀…q₁₀',
    }),
    diagColIdx: translate({
      id: 'rekepConstraintPlayground.diagColIdx',
      message: '节点',
    }),
    diagColX: translate({
      id: 'rekepConstraintPlayground.diagColX',
      message: 'x (m)',
    }),
    diagColY: translate({
      id: 'rekepConstraintPlayground.diagColY',
      message: 'y (m)',
    }),
    diagColTheta: translate({
      id: 'rekepConstraintPlayground.diagColTheta',
      message: 'θ (rad)',
    }),
    diagSeedTitle: translate({
      id: 'rekepConstraintPlayground.diagSeedTitle',
      message: '去重后多起点种子（default_subgoal_starts）',
    }),
    diagConfigSummary: translate({
      id: 'rekepConstraintPlayground.diagConfigSummary',
      message:
        'eps_feas={eps} · reg_weight={reg} · smooth_vel={vel} · smooth_acc={acc} · path_scale={pscale} · subsamples={sub} · midpoint={mid}',
    }),
    onLabel: translate({id: 'rekepConstraintPlayground.onLabel', message: '开'}),
    offLabel: translate({id: 'rekepConstraintPlayground.offLabel', message: '关'}),
    yesLabel: translate({id: 'rekepConstraintPlayground.yesLabel', message: 'True'}),
    noLabel: translate({id: 'rekepConstraintPlayground.noLabel', message: 'False'}),
  };
}
