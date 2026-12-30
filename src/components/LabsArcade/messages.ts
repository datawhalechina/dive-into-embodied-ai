import {translate} from '@docusaurus/Translate';

export interface LabsMessages {
  pageTitle: string;
  pageDescription: string;
  heroEyebrow: string;
  heroTitle: string;
  heroSubtitle: string;
  heroStartRandom: string;
  heroJumpCatalog: string;
  heroSimulationLink: string;
  telemetryTitle: string;
  telemetrySubtitle: string;
  telemetryExplored: string;
  telemetryBadges: string;
  telemetryChaptersLearned: string;
  telemetryRatio: string;
  telemetryReset: string;
  telemetryResetConfirm: string;
  telemetryResetCancel: string;
  telemetryStorageNote: string;
  quaddleTipLabel: string;
  quaddleTipBody: string;
  quaddleTipCta: string;
  quaddleTipMeta: string;
  badgesSectionTitle: string;
  badgesSectionSubtitle: string;
  badgeUnlocked: string;
  badgeLocked: string;
  badgeProgress: string;
  readerMilestonesTitle: string;
  readerMilestonesSubtitle: string;
  readerMilestonesSummary: string;
  readerStartReading: string;
  readerClear: string;
  readerClearConfirm: string;
  readerClearCancel: string;
  readerBadges: Record<
    'chapter-starter' | 'chapter-scholar' | 'chapter-trailblazer',
    {title: string; desc: string}
  >;
  catalogTitle: string;
  catalogSubtitle: string;
  searchLabel: string;
  searchPlaceholder: string;
  categoryGroupLabel: string;
  categoryAll: string;
  localeGroupLabel: string;
  localeAll: string;
  localeTrilingual: string;
  localeZhUi: string;
  statusGroupLabel: string;
  statusAll: string;
  statusTodo: string;
  statusDone: string;
  filterReset: string;
  filterResultCount: string;
  emptyTitle: string;
  emptyBody: string;
  emptyReset: string;
  difficultyBeginner: string;
  difficultyIntermediate: string;
  difficultyAdvanced: string;
  durationMinutes: string;
  badgeTrilingual: string;
  badgeZhUi: string;
  badgeFeatured: string;
  cardOpenLab: string;
  cardReadDoc: string;
  cardStandalone: string;
  cardMarkDone: string;
  cardMarkTodo: string;
  cardDoneLabel: string;
  cardTodoLabel: string;
  runnerClose: string;
  runnerLoading: string;
  runnerErrorTitle: string;
  runnerErrorBody: string;
  runnerFallbackNotice: string;
  runnerOpenDoc: string;
  runnerOpenStandalone: string;
  runnerKeyboardHint: string;
  runnerExploredBadge: string;
  runnerToggleDone: string;
  simPanelTitle: string;
  simPanelSubtitle: string;
  simPanelLaunch: string;
  simPanelQuaddle: string;
  simPanelStatsHint: string;
  duckTabLabel: string;
  duckTabReward: string;
  duckTabLoop: string;
  duckTabGallery: string;
  categories: Record<'safety' | 'vla' | 'physics' | 'navigation' | 'rl', {label: string; desc: string}>;
  badges: Record<
    'first-spark' | 'safety-keeper' | 'brain-tamer' | 'balance-master' | 'pathfinder' | 'arcade-clear',
    {title: string; desc: string}
  >;
  labs: Record<
    | 'rua-safety'
    | 'cbf-safety-filter'
    | 'safety-envelope'
    | 'async-rua-latency'
    | 'action-chunking'
    | 'tri-rate-timeline'
    | 'rekep-constraint'
    | 'simulation-lab'
    | 'lipm-balance'
    | 'sysid-actuator'
    | 'bimanual-impedance'
    | 'cs123-pd'
    | 'cs123-fk'
    | 'cs123-ik'
    | 'mpc-nav'
    | 'vln-topo'
    | 'whole-body-ik'
    | 'sensor-calibration'
    | 'dqn-viz'
    | 'cartpole-pyodide'
    | 'microduck-lesson',
    {title: string; tagline: string; tags: string}
  >;
}

export function labsText(): LabsMessages {
  return {
    pageTitle: translate({id: 'labs.page.title', message: '交互实验室游乐场'}),
    pageDescription: translate({
      id: 'labs.page.description',
      message: '汇集 21 个零配置具身智能浏览器实验：安全闯关、VLA 大脑、物理与平衡、导航感知与强化学习，即点即玩并支持探索打卡。',
    }),
    heroEyebrow: translate({id: 'labs.hero.eyebrow', message: '浏览器零配置 · 21 个交互实验'}),
    heroTitle: translate({id: 'labs.hero.title', message: '打开即玩的具身智能游乐场'}),
    heroSubtitle: translate({
      id: 'labs.hero.subtitle',
      message: '不用配 Python 或 CUDA，在浏览器里拖拽约束、注入故障、推撞机器人并观察反馈曲线，把抽象公式变成直观手感。',
    }),
    heroStartRandom: translate({id: 'labs.hero.startRandom', message: '随机开玩一局'}),
    heroJumpCatalog: translate({id: 'labs.hero.jumpCatalog', message: '浏览全部实验'}),
    heroSimulationLink: translate({id: 'labs.hero.simulationLink', message: '直达 3D 在线仿真'}),
    telemetryTitle: translate({id: 'labs.telemetry.title', message: '探索仪表盘'}),
    telemetrySubtitle: translate({
      id: 'labs.telemetry.subtitle',
      message: '点开任意实验自动打卡，也可手动标记；进度仅保存在当前浏览器本地。',
    }),
    telemetryExplored: translate({id: 'labs.telemetry.explored', message: '已探索实验'}),
    telemetryBadges: translate({id: 'labs.telemetry.badges', message: '解锁徽章'}),
    telemetryChaptersLearned: translate({id: 'labs.telemetry.chaptersLearned', message: '已学章节'}),
    telemetryRatio: translate({id: 'labs.telemetry.ratio', message: '{done} / {total}'}),
    telemetryReset: translate({id: 'labs.telemetry.reset', message: '重置进度'}),
    telemetryResetConfirm: translate({id: 'labs.telemetry.resetConfirm', message: '确认清空'}),
    telemetryResetCancel: translate({id: 'labs.telemetry.resetCancel', message: '取消'}),
    telemetryStorageNote: translate({
      id: 'labs.telemetry.storageNote',
      message: '隐私模式或禁用存储时仍可正常试玩，刷新后不会持久化。',
    }),
    quaddleTipLabel: translate({id: 'labs.quaddleTip.label', message: '延伸互动课'}),
    quaddleTipBody: translate({
      id: 'labs.quaddleTip.body',
      message: '本页主列表汇集 21 个浏览器实验室组件（不虚报总数）；想继续体验 Quaddle 46 项手柄技能与闭链 MJCF 实时控制，可直达配套互动课。',
    }),
    quaddleTipCta: translate({id: 'labs.quaddleTip.cta', message: '体验 Quaddle 46 技能互动课'}),
    quaddleTipMeta: translate({id: 'labs.quaddleTip.meta', message: '另附 · 浏览器 WASM 仿真'}),
    badgesSectionTitle: translate({id: 'labs.badges.title', message: '探索打卡徽章'}),
    badgesSectionSubtitle: translate({
      id: 'labs.badges.subtitle',
      message: '完成指定分类或全站探索即可点亮对应成就徽章。',
    }),
    badgeUnlocked: translate({id: 'labs.badges.unlocked', message: '已解锁'}),
    badgeLocked: translate({id: 'labs.badges.locked', message: '未解锁'}),
    badgeProgress: translate({id: 'labs.badges.progress', message: '{current} / {target}'}),
    readerMilestonesTitle: translate({id: 'labs.reader.title', message: '阅读打卡里程碑'}),
    readerMilestonesSubtitle: translate({
      id: 'labs.reader.subtitle',
      message: '在任意教程章节底部点击「我学完这章了」即可实时同步；清空仅重置章节打卡，保留上方实验探索记录。',
    }),
    readerMilestonesSummary: translate({
      id: 'labs.reader.summary',
      message: '已打卡 {count} 章 · 已点亮 {done} / {total}',
    }),
    readerStartReading: translate({id: 'labs.reader.startReading', message: '前往教程章节打卡'}),
    readerClear: translate({id: 'labs.reader.clear', message: '清空打卡'}),
    readerClearConfirm: translate({id: 'labs.reader.clearConfirm', message: '确认清空章节打卡'}),
    readerClearCancel: translate({id: 'labs.reader.clearCancel', message: '取消'}),
    readerBadges: {
      'chapter-starter': {
        title: translate({id: 'labs.reader.starter.title', message: '初章启航'}),
        desc: translate({id: 'labs.reader.starter.desc', message: '完成任意 1 篇教程章节打卡'}),
      },
      'chapter-scholar': {
        title: translate({id: 'labs.reader.scholar.title', message: '研读达人'}),
        desc: translate({id: 'labs.reader.scholar.desc', message: '累计完成 5 篇教程章节打卡'}),
      },
      'chapter-trailblazer': {
        title: translate({id: 'labs.reader.trailblazer.title', message: '具身行者'}),
        desc: translate({id: 'labs.reader.trailblazer.desc', message: '累计完成 15 篇教程章节打卡'}),
      },
    },
    catalogTitle: translate({id: 'labs.catalog.title', message: 'Bento 实验展厅'}),
    catalogSubtitle: translate({
      id: 'labs.catalog.subtitle',
      message: '按五大主题筛选，点击卡片在当前页按需展开运行，或跳转对应章节阅读完整推导。',
    }),
    searchLabel: translate({id: 'labs.filter.searchLabel', message: '搜索实验室'}),
    searchPlaceholder: translate({id: 'labs.filter.searchPlaceholder', message: '搜索名称、关键词或组件名（如 CBF、LIPM、IK）'}),
    categoryGroupLabel: translate({id: 'labs.filter.categoryLabel', message: '实验主题'}),
    categoryAll: translate({id: 'labs.filter.categoryAll', message: '全部主题'}),
    localeGroupLabel: translate({id: 'labs.filter.localeLabel', message: '界面语言'}),
    localeAll: translate({id: 'labs.filter.localeAll', message: '全部语言'}),
    localeTrilingual: translate({id: 'labs.filter.localeTrilingual', message: '三语界面'}),
    localeZhUi: translate({id: 'labs.filter.localeZhUi', message: '仅中文界面'}),
    statusGroupLabel: translate({id: 'labs.filter.statusLabel', message: '探索状态'}),
    statusAll: translate({id: 'labs.filter.statusAll', message: '全部状态'}),
    statusTodo: translate({id: 'labs.filter.statusTodo', message: '待探索'}),
    statusDone: translate({id: 'labs.filter.statusDone', message: '已探索'}),
    filterReset: translate({id: 'labs.filter.reset', message: '重置筛选'}),
    filterResultCount: translate({id: 'labs.filter.resultCount', message: '显示 {shown} / {total} 个实验室'}),
    emptyTitle: translate({id: 'labs.empty.title', message: '没有找到匹配的实验室'}),
    emptyBody: translate({id: 'labs.empty.body', message: '试着清空关键词或放宽语言与状态筛选条件。'}),
    emptyReset: translate({id: 'labs.empty.reset', message: '显示全部 21 个实验'}),
    difficultyBeginner: translate({id: 'labs.difficulty.beginner', message: '入门'}),
    difficultyIntermediate: translate({id: 'labs.difficulty.intermediate', message: '进阶'}),
    difficultyAdvanced: translate({id: 'labs.difficulty.advanced', message: '深入'}),
    durationMinutes: translate({id: 'labs.duration.minutes', message: '约 {minutes} 分钟'}),
    badgeTrilingual: translate({id: 'labs.lang.trilingual', message: '三语 UI'}),
    badgeZhUi: translate({id: 'labs.lang.zhUi', message: '仅中文 UI'}),
    badgeFeatured: translate({id: 'labs.card.featured', message: '主视觉推荐'}),
    cardOpenLab: translate({id: 'labs.card.openLab', message: '即点即玩'}),
    cardReadDoc: translate({id: 'labs.card.readDoc', message: '配套教程'}),
    cardStandalone: translate({id: 'labs.card.standalone', message: '独立页'}),
    cardMarkDone: translate({id: 'labs.card.markDone', message: '标记已探索'}),
    cardMarkTodo: translate({id: 'labs.card.markTodo', message: '取消已探索'}),
    cardDoneLabel: translate({id: 'labs.card.done', message: '已探索'}),
    cardTodoLabel: translate({id: 'labs.card.todo', message: '待探索'}),
    runnerClose: translate({id: 'labs.runner.close', message: '关闭实验室'}),
    runnerLoading: translate({id: 'labs.runner.loading', message: '正在按需加载交互组件…'}),
    runnerErrorTitle: translate({id: 'labs.runner.errorTitle', message: '实验室加载失败'}),
    runnerErrorBody: translate({
      id: 'labs.runner.errorBody',
      message: '当前浏览器未能成功加载该交互模块，你可以直接打开配套教程或独立页面继续体验。',
    }),
    runnerFallbackNotice: translate({
      id: 'labs.runner.fallbackNotice',
      message: '诚实提示：该旧版交互微件界面目前仅提供中文，下方内容已标注为简体中文（zh-Hans）。',
    }),
    runnerOpenDoc: translate({id: 'labs.runner.openDoc', message: '前往配套章节'}),
    runnerOpenStandalone: translate({id: 'labs.runner.openStandalone', message: '打开全屏独立页'}),
    runnerKeyboardHint: translate({id: 'labs.runner.keyboardHint', message: '按 Esc 可随时关闭并返回卡片'}),
    runnerExploredBadge: translate({id: 'labs.runner.exploredBadge', message: '已自动打卡'}),
    runnerToggleDone: translate({id: 'labs.runner.toggleDone', message: '切换打卡状态'}),
    simPanelTitle: translate({id: 'labs.simPanel.title', message: '7 款机器人 MuJoCo WASM 在线仿真'}),
    simPanelSubtitle: translate({
      id: 'labs.simPanel.subtitle',
      message: '为保持本页轻快流畅，重型 Three.js 与 MuJoCo WASM 引擎将在独立全屏仿真页按需启动。支持 4 大物理场景、4 套全景背景与实时外力推撞恢复。',
    }),
    simPanelLaunch: translate({id: 'labs.simPanel.launch', message: '启动全屏 3D 仿真 (/simulation)'}),
    simPanelQuaddle: translate({id: 'labs.simPanel.quaddle', message: '前往 Quaddle 46 技能互动课'}),
    simPanelStatsHint: translate({id: 'labs.simPanel.statsHint', message: '涵盖 0.15 m 桌面连杆狗到 1.80 m 全尺寸双足人形：'}),
    duckTabLabel: translate({id: 'labs.duck.tabLabel', message: 'MicroDuck 互动实验切换'}),
    duckTabReward: translate({id: 'labs.duck.tabReward', message: '奖励设计实验'}),
    duckTabLoop: translate({id: 'labs.duck.tabLoop', message: '训练闭环演示'}),
    duckTabGallery: translate({id: 'labs.duck.tabGallery', message: '动作回放画廊'}),
    categories: {
      safety: {
        label: translate({id: 'labs.category.safety.label', message: '安全闯关'}),
        desc: translate({id: 'labs.category.safety.desc', message: '故障注入、控制屏障滤波、物理安全包络与异步急停时延'}),
      },
      vla: {
        label: translate({id: 'labs.category.vla.label', message: 'VLA 大脑'}),
        desc: translate({id: 'labs.category.vla.desc', message: '动作分块平滑、三频异步时序与关系关键点约束'}),
      },
      physics: {
        label: translate({id: 'labs.category.physics.label', message: '物理与平衡'}),
        desc: translate({id: 'labs.category.physics.desc', message: '三维仿真、倒立摆抗推、双臂阻抗、SysID 与控制/运动学'}),
      },
      navigation: {
        label: translate({id: 'labs.category.navigation.label', message: '导航感知'}),
        desc: translate({id: 'labs.category.navigation.desc', message: '滚动时域 MPC/MPPI 避障、语义拓扑防死循环、全身协同 IK 与传感器外参标定'}),
      },
      rl: {
        label: translate({id: 'labs.category.rl.label', message: '强化学习'}),
        desc: translate({id: 'labs.category.rl.desc', message: 'DQN 价值迭代、Pyodide 倒立摆与 MicroDuck 奖励设计'}),
      },
    },
    badges: {
      'first-spark': {
        title: translate({id: 'labs.badge.firstSpark.title', message: '初次点火'}),
        desc: translate({id: 'labs.badge.firstSpark.desc', message: '点开并探索任意 1 个实验室'}),
      },
      'safety-keeper': {
        title: translate({id: 'labs.badge.safetyKeeper.title', message: '安全守门员'}),
        desc: translate({id: 'labs.badge.safetyKeeper.desc', message: '集齐「安全闯关」全部 4 个实验'}),
      },
      'brain-tamer': {
        title: translate({id: 'labs.badge.brainTamer.title', message: '大脑驯兽师'}),
        desc: translate({id: 'labs.badge.brainTamer.desc', message: '集齐「VLA 大脑」全部 3 个实验'}),
      },
      'balance-master': {
        title: translate({id: 'labs.badge.balanceMaster.title', message: '平衡大师'}),
        desc: translate({id: 'labs.badge.balanceMaster.desc', message: '集齐「物理与平衡」全部 7 个实验'}),
      },
      pathfinder: {
        title: translate({id: 'labs.badge.pathfinder.title', message: '寻路先锋'}),
        desc: translate({id: 'labs.badge.pathfinder.desc', message: '集齐「导航感知」全部 4 个实验'}),
      },
      'arcade-clear': {
        title: translate({id: 'labs.badge.arcadeClear.title', message: '游乐场全通'}),
        desc: translate({id: 'labs.badge.arcadeClear.desc', message: '完成全站全部 21 个交互实验室打卡'}),
      },
    },
    labs: {
      'rua-safety': {
        title: translate({id: 'labs.item.ruaSafety.title', message: 'RUA 安全围栏演示台'}),
        tagline: translate({
          id: 'labs.item.ruaSafety.tagline',
          message: '对比朴素执行与 harness 围栏，注入丢包、旧帧与漂移故障，观察制动限速与 UNKNOWN_STATE 隔离恢复。',
        }),
        tags: translate({id: 'labs.item.ruaSafety.tags', message: 'MCP · 故障注入 · 急停复位'}),
      },
      'cbf-safety-filter': {
        title: translate({id: 'labs.item.cbfSafetyFilter.title', message: 'CBF-QP 安全滤波台'}),
        tagline: translate({
          id: 'labs.item.cbfSafetyFilter.tagline',
          message: '调节屏障系数 α 与速度上限，观察半空间可行域、双障碍对称死锁与绕行逃逸恢复。',
        }),
        tags: translate({id: 'labs.item.cbfSafetyFilter.tags', message: '控制屏障 · QP · 死锁恢复'}),
      },
      'safety-envelope': {
        title: translate({id: 'labs.item.safetyEnvelope.title', message: '物理安全包络与碰撞能量台'}),
        tagline: translate({
          id: 'labs.item.safetyEnvelope.tagline',
          message: '联动速度、质量与接触面积，对比夹挤压强越界、SSM 分解与 40 ms 抱闸滞后曲线。',
        }),
        tags: translate({id: 'labs.item.safetyEnvelope.tags', message: 'SSM · 碰撞压强 · 抱闸滞后'}),
      },
      'async-rua-latency': {
        title: translate({id: 'labs.item.asyncRuaLatency.title', message: '异步 RUA 时延与急停演示台'}),
        tagline: translate({
          id: 'labs.item.asyncRuaLatency.tagline',
          message: '同轴对比串行阻塞、3D 卸载与 QuickSpotter 异步解耦，调节 γ 漂移、尾部抖动与过期帧门禁。',
        }),
        tags: translate({id: 'labs.item.asyncRuaLatency.tags', message: 'QuickSpotter · γ 漂移 · 急停复位'}),
      },
      'action-chunking': {
        title: translate({id: 'labs.item.actionChunking.title', message: 'Action Chunking 与 RTC 平滑台'}),
        tagline: translate({
          id: 'labs.item.actionChunking.tagline',
          message: '拖动推理延迟 d 与执行地平线 s，同轴比较硬切换跳变、时序集成与 RTC 异步平滑轨迹。',
        }),
        tags: translate({id: 'labs.item.actionChunking.tags', message: 'RTC · 掩码权重 · 欠载 ZOH'}),
      },
      'tri-rate-timeline': {
        title: translate({id: 'labs.item.triRateTimeline.title', message: '端侧三频时序与降级模拟器'}),
        tagline: translate({
          id: 'labs.item.triRateTimeline.tagline',
          message: '可视化 1 Hz Agent / 50 Hz VLA / 500 Hz PD 无锁三缓冲时序、抖动与 L0–L3 降级状态机。',
        }),
        tags: translate({id: 'labs.item.triRateTimeline.tags', message: 'SPSC · 单调时钟 · L0-L3'}),
      },
      'rekep-constraint': {
        title: translate({id: 'labs.item.rekepConstraint.title', message: 'ReKep 2D 关系约束与绕障台'}),
        tagline: translate({
          id: 'labs.item.rekepConstraint.tagline',
          message: '对比弦隧穿拒收与段中点约束，体验阻尼 LM 多起点绕障迭代、冲突拒收与有界回溯。',
        }),
        tags: translate({id: 'labs.item.rekepConstraint.tags', message: 'SE(2) · 阻尼 LM · 防隧穿'}),
      },
      'simulation-lab': {
        title: translate({id: 'labs.item.simulationLab.title', message: '7 款机器人 MuJoCo WASM 在线仿真'}),
        tagline: translate({
          id: 'labs.item.simulationLab.tagline',
          message: '免安装操控 Quaddle、Go2、Pupper v3、MicroDuck 与 Unitree G1 / H1 / H1-2，支持 4 大物理场景、4 套全景背景与实时外力推撞测试。',
        }),
        tags: translate({id: 'labs.item.simulationLab.tags', message: 'MuJoCo WASM · ONNX · 推撞恢复'}),
      },
      'lipm-balance': {
        title: translate({id: 'labs.item.lipmBalance.title', message: 'LIPM + Capture Point 平衡台'}),
        tagline: translate({
          id: 'labs.item.lipmBalance.tagline',
          message: '切换 G1 与 MicroDuck 尺度与推力冲量，直观观察瞬时捕获点、CMP 髋策略与多步恢复。',
        }),
        tags: translate({id: 'labs.item.lipmBalance.tags', message: 'DCM · 摩擦锥 · 延迟失稳'}),
      },
      'sysid-actuator': {
        title: translate({id: 'labs.item.sysidActuator.title', message: 'QDD 执行器 SysID 标定台'}),
        tagline: translate({
          id: 'labs.item.sysidActuator.tagline',
          message: '调节滞后、库仑摩擦与岭回归正则 λ，检视延迟 RMSE 谷底、条件数仪表与留出波形。',
        }),
        tags: translate({id: 'labs.item.sysidActuator.tags', message: '岭回归 · 延迟扫描 · 闭环验证'}),
      },
      'bimanual-impedance': {
        title: translate({id: 'labs.item.bimanualImpedance.title', message: '双臂协同阻抗与内力演示台'}),
        tagline: translate({
          id: 'labs.item.bimanualImpedance.tagline',
          message: '调节内力目标、摩擦系数与外力脉冲，观察库伦摩擦锥、零空间内力钳位与缩放不变性。',
        }),
        tags: translate({id: 'labs.item.bimanualImpedance.tags', message: '6-DoF 闭链 · 摩擦锥 · 零空间'}),
      },
      'cs123-pd': {
        title: translate({id: 'labs.item.cs123Pd.title', message: 'PD / PID 闭环控制实验室'}),
        tagline: translate({
          id: 'labs.item.cs123Pd.tagline',
          message: '从执行器、齿轮传动到 PID 悬停、单关节机械臂与积分饱和，实时调参看响应与误差。',
        }),
        tags: translate({id: 'labs.item.cs123Pd.tags', message: 'Kp / Ki / Kd · 积分饱和'}),
      },
      'cs123-fk': {
        title: translate({id: 'labs.item.cs123Fk.title', message: 'FK 正运动学实验室'}),
        tagline: translate({
          id: 'labs.item.cs123Fk.tagline',
          message: '拖动 3-DoF 平面臂关节角，理解位姿、齐次变换、工作空间散点与雅可比矩阵。',
        }),
        tags: translate({id: 'labs.item.cs123Fk.tags', message: '3-DoF · 齐次变换 · 雅可比'}),
      },
      'cs123-ik': {
        title: translate({id: 'labs.item.cs123Ik.title', message: 'IK 逆运动学实验室'}),
        tagline: translate({
          id: 'labs.item.cs123Ik.tagline',
          message: '拖动目标点观察解析解与 DLS 阻尼最小二乘数值逆解、奇异位形及轨迹跟踪误差。',
        }),
        tags: translate({id: 'labs.item.cs123Ik.tags', message: 'DLS 阻尼 · 奇异点 · 逆解'}),
      },
      'mpc-nav': {
        title: translate({id: 'labs.item.mpcNav.title', message: '滚动时域 MPC / MPPI 避障演示台'}),
        tagline: translate({
          id: 'labs.item.mpcNav.tagline',
          message: '调节预测时域 H、温度系数 λ 与动态障碍速度，对比 MPPI / CEM 与短视陷阱、双峰平均回退及 fail-closed 停机。',
        }),
        tags: translate({id: 'labs.item.mpcNav.tags', message: 'MPPI · CEM · 双峰回退 · RK2'}),
      },
      'vln-topo': {
        title: translate({id: 'labs.item.vlnTopo.title', message: 'VLN 拓扑规划防死循环台'}),
        tagline: translate({
          id: 'labs.item.vlnTopo.tagline',
          message: '在 5 组室内图中实时封路或解封走廊，对比 Dijkstra 绕行、候选隔离与诚实停机判据。',
        }),
        tags: translate({id: 'labs.item.vlnTopo.tags', message: 'Dijkstra · 前沿打分 · 周期守卫'}),
      },
      'whole-body-ik': {
        title: translate({id: 'labs.item.wholeBodyIk.title', message: '底盘-机械臂零空间全身 IK 演示台'}),
        tagline: translate({
          id: 'labs.item.wholeBodyIk.tagline',
          message: '拖拽目标位姿对比固定底盘 vs 6-DoF 全身协同，直观观察可操作度椭圆、零空间限位回避、任务泄漏与自适应阻尼保护。',
        }),
        tags: translate({id: 'labs.item.wholeBodyIk.tags', message: '6-DoF IK · DLS 阻尼 · 零空间'}),
      },
      'sensor-calibration': {
        title: translate({id: 'labs.item.sensorCalibration.title', message: '传感器外参在线标定实验'}),
        tagline: translate({
          id: 'labs.item.sensorCalibration.tagline',
          message: '把相机外参偏航误差映射到机械臂、移动车与四足任务误差，调节增益观察收敛验收。',
        }),
        tags: translate({id: 'labs.item.sensorCalibration.tags', message: 'Yaw 偏差 · 在线更新 · 验收'}),
      },
      'dqn-viz': {
        title: translate({id: 'labs.item.dqnViz.title', message: 'DQN 价值迭代可视化'}),
        tagline: translate({
          id: 'labs.item.dqnViz.tagline',
          message: '在 5×5 网格中运行训练与评估，观察热力图、经验回放池、ε-贪婪探索与 TD 损失曲线。',
        }),
        tags: translate({id: 'labs.item.dqnViz.tags', message: 'Q 值 · 回放池 · ε-贪婪'}),
      },
      'cartpole-pyodide': {
        title: translate({id: 'labs.item.cartpolePyodide.title', message: 'CartPole-v1 浏览器 Python'}),
        tagline: translate({
          id: 'labs.item.cartpolePyodide.tagline',
          message: '通过 Pyodide 在浏览器直接运行 Gymnasium 风格的 CartPole 倒立摆 reset/step 交互循环。',
        }),
        tags: translate({id: 'labs.item.cartpolePyodide.tags', message: 'Pyodide · Gymnasium · 倒立摆'}),
      },
      'microduck-lesson': {
        title: translate({id: 'labs.item.microduckLesson.title', message: 'MicroDuck 奖励与训练互动课'}),
        tagline: translate({
          id: 'labs.item.microduckLesson.tagline',
          message: '一站切换三大教学组件：奖励权重权衡实验、PPO 五步训练闭环演示与仿真策略回放画廊。',
        }),
        tags: translate({id: 'labs.item.microduckLesson.tags', message: '奖励设计 · PPO 闭环 · 视频'}),
      },
    },
  };
}
