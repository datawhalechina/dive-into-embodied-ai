import {translate} from '@docusaurus/Translate';
import type {ScenarioId, StopReason, StrategyId} from './simulation';

export function vlnTopoPlaygroundText() {
  return {
    eyebrow: translate({
      id: 'vlnTopoPlayground.eyebrow',
      message: '交互式拓扑导航实验室 · 纯 TypeScript 确定性代理',
    }),
    title: translate({
      id: 'vlnTopoPlayground.title',
      message: 'VLN 语义拓扑图探索、障碍重规划与防死循环演示台',
    }),
    disclaimer: translate({
      id: 'vlnTopoPlayground.disclaimer',
      message:
        '声明：本组件在浏览器内以纯 TypeScript（零外部依赖）1:1 镜像 codes/practices/mobile-manipulation/vln-topo-sandbox/ 的增量信念拓扑图、确定性 Dijkstra 三元平局裁决、访问惩罚前沿打分与 AntiLoopVerifier 守卫。权重（α=1.0、β=0.08、γ=0.35、λ=0.25）及节点 V_sem 均为理想化确定性代理参数，不代表真实 VLM、Habitat/Matterport3D 评测结果或 Nav2 真机底盘验证。',
    }),
    controlsRegionLabel: translate({
      id: 'vlnTopoPlayground.controlsRegionLabel',
      message: '场景预设、策略选择与播放控制',
    }),
    scenariosLabel: translate({
      id: 'vlnTopoPlayground.scenariosLabel',
      message: '室内拓扑场景（5 组）',
    }),
    strategiesLabel: translate({
      id: 'vlnTopoPlayground.strategiesLabel',
      message: '规划与守卫策略（3 种）',
    }),
    play: translate({
      id: 'vlnTopoPlayground.play',
      message: '播放',
    }),
    pause: translate({
      id: 'vlnTopoPlayground.pause',
      message: '暂停',
    }),
    stepBack: translate({
      id: 'vlnTopoPlayground.stepBack',
      message: '上一步',
    }),
    stepForward: translate({
      id: 'vlnTopoPlayground.stepForward',
      message: '下一步',
    }),
    resetScenario: translate({
      id: 'vlnTopoPlayground.resetScenario',
      message: '重置',
    }),
    paramsHeading: translate({
      id: 'vlnTopoPlayground.paramsHeading',
      message: '前沿效用权重与防死循环参数',
    }),
    alphaLabel: translate({
      id: 'vlnTopoPlayground.alphaLabel',
      message: '语义引导权重 α',
    }),
    betaLabel: translate({
      id: 'vlnTopoPlayground.betaLabel',
      message: '路径代价权重 β',
    }),
    gammaLabel: translate({
      id: 'vlnTopoPlayground.gammaLabel',
      message: '探索增益权重 γ',
    }),
    visitPenaltyLabel: translate({
      id: 'vlnTopoPlayground.visitPenaltyLabel',
      message: '访问惩罚权重 λ (visit_penalty)',
    }),
    visitPenaltyLockedHint: translate({
      id: 'vlnTopoPlayground.visitPenaltyLockedHint',
      message: '当前为 naive_no_penalty 基线，固定 λ = 0.00 且关闭守卫。',
    }),
    maxNodeVisitsLabel: translate({
      id: 'vlnTopoPlayground.maxNodeVisitsLabel',
      message: '单节点访问上限 max_node_visits',
    }),
    guardDisabledHint: translate({
      id: 'vlnTopoPlayground.guardDisabledHint',
      message: '当前策略关闭 AntiLoopVerifier 强制隔离，仅统计周期与超限次数。',
    }),
    showOracleLabel: translate({
      id: 'vlnTopoPlayground.showOracleLabel',
      message: '调试视角：透视未揭晓真值目标与待触发封路',
    }),
    goalInstructionLabel: translate({
      id: 'vlnTopoPlayground.goalInstructionLabel',
      message: '自然语言目标指令',
    }),
    manualOverridesHeading: translate({
      id: 'vlnTopoPlayground.manualOverridesHeading',
      message: '手动动态障碍覆盖',
    }),
    manualOverridesEmpty: translate({
      id: 'vlnTopoPlayground.manualOverridesEmpty',
      message:
        '点击右侧拓扑图中的任意已观测边（或下方边按钮），即可实时封路或解封并触发重规划。',
    }),
    clearOverrides: translate({
      id: 'vlnTopoPlayground.clearOverrides',
      message: '清除全部手动障碍',
    }),
    removeOverrideAria: translate({
      id: 'vlnTopoPlayground.removeOverrideAria',
      message: '移除边 {edge} 的手动障碍覆盖',
    }),
    overrideBlockedTag: translate({
      id: 'vlnTopoPlayground.overrideBlockedTag',
      message: '手动封路 @ t={step}',
    }),
    overrideUnblockedTag: translate({
      id: 'vlnTopoPlayground.overrideUnblockedTag',
      message: '手动解封 @ t={step}',
    }),
    edgeControlsLabel: translate({
      id: 'vlnTopoPlayground.edgeControlsLabel',
      message: '已观测边障碍切换（支持键盘 Enter / Space）：',
    }),
    edgeStatusOpen: translate({
      id: 'vlnTopoPlayground.edgeStatusOpen',
      message: '畅通',
    }),
    edgeStatusBlocked: translate({
      id: 'vlnTopoPlayground.edgeStatusBlocked',
      message: '阻断',
    }),
    edgeToggleAria: translate({
      id: 'vlnTopoPlayground.edgeToggleAria',
      message: '切换走廊 {u} — {v}（{length} m），当前状态：{status}',
    }),
    scenarios: {
      nominal: translate({
        id: 'vlnTopoPlayground.scenario.nominal',
        message: 'nominal · 常规公寓',
      }),
      blocked_corridor_bypass: translate({
        id: 'vlnTopoPlayground.scenario.blocked_corridor_bypass',
        message: 'blocked_corridor_bypass · 封路绕行',
      }),
      blocked_no_bypass: translate({
        id: 'vlnTopoPlayground.scenario.blocked_no_bypass',
        message: 'blocked_no_bypass · 封路无绕行',
      }),
      semantic_trap_antiloop: translate({
        id: 'vlnTopoPlayground.scenario.semantic_trap_antiloop',
        message: 'semantic_trap_antiloop · 语义诱饵',
      }),
      dead_end_and_cycle_guard: translate({
        id: 'vlnTopoPlayground.scenario.dead_end_and_cycle_guard',
        message: 'dead_end_and_cycle_guard · 三节点死环',
      }),
    } satisfies Record<ScenarioId, string>,
    goalInstructions: {
      nominal: translate({
        id: 'vlnTopoPlayground.goal.nominal',
        message: '前往厨房台面寻找红色马克杯（kitchen）',
      }),
      blocked_corridor_bypass: translate({
        id: 'vlnTopoPlayground.goal.blocked_corridor_bypass',
        message: '穿过主走廊抵达实验室物料架（lab_goal）',
      }),
      blocked_no_bypass: translate({
        id: 'vlnTopoPlayground.goal.blocked_no_bypass',
        message: '进入机房检查绿色信标（server_goal，防火门动态关闭）',
      }),
      semantic_trap_antiloop: translate({
        id: 'vlnTopoPlayground.goal.semantic_trap_antiloop',
        message: '越过低分东侧走廊寻找红色工具箱（workshop_goal）',
      }),
      dead_end_and_cycle_guard: translate({
        id: 'vlnTopoPlayground.goal.dead_end_and_cycle_guard',
        message: '在封闭办公翼区寻找遗失的蓝色门禁卡（场景内无目标）',
      }),
    } satisfies Record<ScenarioId, string>,
    presetHints: {
      nominal: translate({
        id: 'vlnTopoPlayground.presetHint.nominal',
        message:
          '无封路常规公寓，语义梯度清晰。3 种策略实测结果完全一致：3 步抵达 kitchen，l_i = p_i = 7.5 m，SPL = 1.0，零重规划与零成环；可在 t=1 点击 living — hallway 体验实时封路绕行 dining。',
      }),
      blocked_corridor_bypass: translate({
        id: 'vlnTopoPlayground.presetHint.blocked_corridor_bypass',
        message:
          '到达 corridor_gate 时动态触发 (corridor_gate, lab_goal) 封路（barrier_closed）。3 种策略均触发 1 次重规划并经 north_hall → pantry 绕行，6 步抵达，事件后 l_i = 11.0 m、p_i = 15.0 m、SPL = 0.7333。',
      }),
      blocked_no_bypass: translate({
        id: 'vlnTopoPlayground.presetHint.blocked_no_bypass',
        message:
          '唯一通向 server_goal 的防火门动态关闭（fire_door_closed）。naive_no_penalty（18 步、14 次成环）与 visit_penalty_no_guard（18 步、4 次成环）均耗尽预算；visit_penalty 仅 4 步（10.5 m）即诚实停机 NO_VALIDATED_BYPASS。',
      }),
      semantic_trap_antiloop: translate({
        id: 'vlnTopoPlayground.presetHint.semantic_trap_antiloop',
        message:
          '高语义干扰房 trap_a (0.95) 与 trap_b (0.90) 诱发乒乓往返。naive_no_penalty 原地打转 20 步失败（16 次成环，SPL = 0.0）；visit_penalty_no_guard 10 步逃逸（SPL = 0.2727）；visit_penalty 仅 8 步隔离双诱饵抵达（SPL = 0.3333，l_i = 6.0 m）。',
      }),
      dead_end_and_cycle_guard: translate({
        id: 'vlnTopoPlayground.presetHint.dead_end_and_cycle_guard',
        message:
          'loop_a/b/c 构成三节点高分诱饵环且场景内无目标。无守卫的两种策略均走满 20 步失败（成环 12 次 / 4 次）；visit_penalty 在 t=7 捕获周期 3 环并隔离三节点，经 loop_b 借道复核 storage 后在 t=9 诚实停机 CYCLE_GUARD_STOP。',
      }),
    } satisfies Record<ScenarioId, string>,
    strategies: {
      naive_no_penalty: translate({
        id: 'vlnTopoPlayground.strategy.naive_no_penalty',
        message: 'naive_no_penalty · 无惩罚无守卫',
      }),
      visit_penalty_no_guard: translate({
        id: 'vlnTopoPlayground.strategy.visit_penalty_no_guard',
        message: 'visit_penalty_no_guard · 仅惩罚无守卫',
      }),
      visit_penalty: translate({
        id: 'vlnTopoPlayground.strategy.visit_penalty',
        message: 'visit_penalty · 惩罚 + 防死循环守卫',
      }),
    } satisfies Record<StrategyId, string>,
    stopReasons: {
      GOAL_REACHED: translate({
        id: 'vlnTopoPlayground.stop.GOAL_REACHED',
        message: '抵达目标 · GOAL_REACHED',
      }),
      NO_VALIDATED_BYPASS: translate({
        id: 'vlnTopoPlayground.stop.NO_VALIDATED_BYPASS',
        message: '诚实停机 · 无绕行路径',
      }),
      CYCLE_GUARD_STOP: translate({
        id: 'vlnTopoPlayground.stop.CYCLE_GUARD_STOP',
        message: '诚实停机 · 守卫隔离耗尽',
      }),
      STEP_BUDGET_EXHAUSTED: translate({
        id: 'vlnTopoPlayground.stop.STEP_BUDGET_EXHAUSTED',
        message: '预算耗尽 · STEP_BUDGET_EXHAUSTED',
      }),
      NO_CANDIDATE_LEFT: translate({
        id: 'vlnTopoPlayground.stop.NO_CANDIDATE_LEFT',
        message: '无可用候选 · NO_CANDIDATE_LEFT',
      }),
    } satisfies Record<StopReason, string>,
    customParamsBanner: translate({
      id: 'vlnTopoPlayground.customParamsBanner',
      message:
        '当前使用自定义权重或手动障碍覆盖，KPI 与对比表均已实时重算；点击「重置」或「清除全部手动障碍」可恢复 Python 默认基线。',
    }),
    alertBlockChanged: translate({
      id: 'vlnTopoPlayground.alertBlockChanged',
      message: '当前步观测到走廊通断状态变化，规划器已清除旧路径并触发 Dijkstra 重规划。',
    }),
    alertCycleDetected: translate({
      id: 'vlnTopoPlayground.alertCycleDetected',
      message: '检测到周期 {period} 成环：{nodes}。',
    }),
    alertCycleQuarantinedSuffix: translate({
      id: 'vlnTopoPlayground.alertCycleQuarantinedSuffix',
      message: ' 守卫已隔离上述节点的目标候选资格，同时保留其相连边用于安全借道。',
    }),
    alertCycleLoggedSuffix: translate({
      id: 'vlnTopoPlayground.alertCycleLoggedSuffix',
      message: ' 当前策略未启用守卫，仅计数不隔离。',
    }),
    alertVisitCap: translate({
      id: 'vlnTopoPlayground.alertVisitCap',
      message: '节点 {node} 到访次数达到 {count}，超过访问上限。',
    }),
    alertHonestBypass: translate({
      id: 'vlnTopoPlayground.alertHonestBypass',
      message:
        '诚实停机（NO_VALIDATED_BYPASS）：已无未访未隔离可达前沿，机器人拒绝虚报任务完成（claimed_done = false）。',
    }),
    alertHonestCycle: translate({
      id: 'vlnTopoPlayground.alertHonestCycle',
      message:
        '诚实停机（CYCLE_GUARD_STOP）：剩余候选区域已被周期/访问守卫全部隔离，拒绝虚报完成（claimed_done = false）。',
    }),
    alertBudgetExhausted: translate({
      id: 'vlnTopoPlayground.alertBudgetExhausted',
      message:
        '步数预算耗尽（STEP_BUDGET_EXHAUSTED）：未能抵达目标，也未触发诚实停机判据。',
    }),
    kpiStepLabel: translate({
      id: 'vlnTopoPlayground.kpiStepLabel',
      message: '当前步数 / 已走路径',
    }),
    kpiSplLabel: translate({
      id: 'vlnTopoPlayground.kpiSplLabel',
      message: '最优路径 l_i / 回合 SPL',
    }),
    kpiUnreachable: translate({
      id: 'vlnTopoPlayground.kpiUnreachable',
      message: '不可达',
    }),
    kpiReplansLabel: translate({
      id: 'vlnTopoPlayground.kpiReplansLabel',
      message: '重规划 / 已观测封路边',
    }),
    kpiCyclesLabel: translate({
      id: 'vlnTopoPlayground.kpiCyclesLabel',
      message: '成环检测 / 访问超限',
    }),
    kpiQuarantinedLabel: translate({
      id: 'vlnTopoPlayground.kpiQuarantinedLabel',
      message: '已隔离节点（保留借道）',
    }),
    kpiHonestLabel: translate({
      id: 'vlnTopoPlayground.kpiHonestLabel',
      message: '诚实停机 / claimed_done',
    }),
    kpiNone: translate({
      id: 'vlnTopoPlayground.kpiNone',
      message: '无',
    }),
    mapHeading: translate({
      id: 'vlnTopoPlayground.mapHeading',
      message: '在线信念拓扑图 vs 未观测真值轮廓',
    }),
    mapStepBadge: translate({
      id: 'vlnTopoPlayground.mapStepBadge',
      message: 't = {step} / {total} · 节点 {known}/{all}',
    }),
    mapAriaLabel: translate({
      id: 'vlnTopoPlayground.mapAriaLabel',
      message:
        '交互式语义拓扑图：实线表示机器人已观测走廊，虚线轮廓表示未揭晓区域，点击已观测边可切换动态障碍阻断并触发重规划',
    }),
    scrubberLabel: translate({
      id: 'vlnTopoPlayground.scrubberLabel',
      message: '时间步回放滑块 (t)',
    }),
    legendRobot: translate({
      id: 'vlnTopoPlayground.legendRobot',
      message: '当前位置',
    }),
    legendFrontier: translate({
      id: 'vlnTopoPlayground.legendFrontier',
      message: '未访前沿 (n=0)',
    }),
    legendVisit1: translate({
      id: 'vlnTopoPlayground.legendVisit1',
      message: '已访 1 次',
    }),
    legendVisit2: translate({
      id: 'vlnTopoPlayground.legendVisit2',
      message: '已访 2 次',
    }),
    legendVisit3: translate({
      id: 'vlnTopoPlayground.legendVisit3',
      message: '已访 3+ 次',
    }),
    legendQuarantined: translate({
      id: 'vlnTopoPlayground.legendQuarantined',
      message: '已隔离 (可借道)',
    }),
    legendGoal: translate({
      id: 'vlnTopoPlayground.legendGoal',
      message: '已确认目标',
    }),
    legendUnknown: translate({
      id: 'vlnTopoPlayground.legendUnknown',
      message: '未观测节点',
    }),
    legendPlanned: translate({
      id: 'vlnTopoPlayground.legendPlanned',
      message: 'Dijkstra 规划路径',
    }),
    legendWalked: translate({
      id: 'vlnTopoPlayground.legendWalked',
      message: '已走轨迹',
    }),
    legendBlocked: translate({
      id: 'vlnTopoPlayground.legendBlocked',
      message: '阻断走廊',
    }),
    svgUnknownTag: translate({
      id: 'vlnTopoPlayground.svgUnknownTag',
      message: '未知',
    }),
    svgQuarantineTag: translate({
      id: 'vlnTopoPlayground.svgQuarantineTag',
      message: '隔离',
    }),
    svgOracleGoalTag: translate({
      id: 'vlnTopoPlayground.svgOracleGoalTag',
      message: '真值目标',
    }),
    svgOracleEventTag: translate({
      id: 'vlnTopoPlayground.svgOracleEventTag',
      message: '待封路',
    }),
    svgBlockedTag: translate({
      id: 'vlnTopoPlayground.svgBlockedTag',
      message: '阻断',
    }),
    candidatesHeading: translate({
      id: 'vlnTopoPlayground.candidatesHeading',
      message: '候选用效分解表 U_topo（当前决策拍）',
    }),
    candidatesEmpty: translate({
      id: 'vlnTopoPlayground.candidatesEmpty',
      message: '当前步无可选的非隔离可达候选节点。',
    }),
    colNode: translate({
      id: 'vlnTopoPlayground.colNode',
      message: '候选节点',
    }),
    colUtility: translate({
      id: 'vlnTopoPlayground.colUtility',
      message: 'U_topo',
    }),
    colSem: translate({
      id: 'vlnTopoPlayground.colSem',
      message: 'V_sem',
    }),
    colGeo: translate({
      id: 'vlnTopoPlayground.colGeo',
      message: 'C_geo (m)',
    }),
    colExp: translate({
      id: 'vlnTopoPlayground.colExp',
      message: 'I_exp',
    }),
    colVisit: translate({
      id: 'vlnTopoPlayground.colVisit',
      message: '惩罚项 (-λ·n_t)',
    }),
    colPath: translate({
      id: 'vlnTopoPlayground.colPath',
      message: 'Dijkstra 路径',
    }),
    selectedTag: translate({
      id: 'vlnTopoPlayground.selectedTag',
      message: '选中',
    }),
    visitedTag: translate({
      id: 'vlnTopoPlayground.visitedTag',
      message: '重访',
    }),
    eventsHeading: translate({
      id: 'vlnTopoPlayground.eventsHeading',
      message: '守卫与动态封路事件时间线',
    }),
    eventsEmpty: translate({
      id: 'vlnTopoPlayground.eventsEmpty',
      message: '截至当前步尚未触发动态封路或防死循环守卫事件。',
    }),
    eventBlocked: translate({
      id: 'vlnTopoPlayground.eventBlocked',
      message: '封路',
    }),
    eventUnblocked: translate({
      id: 'vlnTopoPlayground.eventUnblocked',
      message: '解封',
    }),
    eventQuarantined: translate({
      id: 'vlnTopoPlayground.eventQuarantined',
      message: '隔离目标 {node}（保留边通行）',
    }),
    trajectoryLabel: translate({
      id: 'vlnTopoPlayground.trajectoryLabel',
      message: '已走轨迹',
    }),
    compareHeading: translate({
      id: 'vlnTopoPlayground.compareHeading',
      message: '当前场景三策略实时对照（点击行切换策略）',
    }),
    colStrategy: translate({
      id: 'vlnTopoPlayground.colStrategy',
      message: '策略',
    }),
    colStopReason: translate({
      id: 'vlnTopoPlayground.colStopReason',
      message: '终止判据',
    }),
    colMoves: translate({
      id: 'vlnTopoPlayground.colMoves',
      message: '步数',
    }),
    colPathRatio: translate({
      id: 'vlnTopoPlayground.colPathRatio',
      message: 'p_i / l_i (m)',
    }),
    colReplans: translate({
      id: 'vlnTopoPlayground.colReplans',
      message: '重规划',
    }),
    colCycles: translate({
      id: 'vlnTopoPlayground.colCycles',
      message: '成环',
    }),
    colHonest: translate({
      id: 'vlnTopoPlayground.colHonest',
      message: '诚实停机',
    }),
    yesLabel: translate({
      id: 'vlnTopoPlayground.yesLabel',
      message: '是',
    }),
    noLabel: translate({
      id: 'vlnTopoPlayground.noLabel',
      message: '否',
    }),
  };
}
