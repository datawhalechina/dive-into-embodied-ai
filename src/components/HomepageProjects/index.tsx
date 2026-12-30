import {translate} from '@docusaurus/Translate';
import React, {useState} from 'react';
import Link from '@docusaurus/Link';
import useBaseUrl from '@docusaurus/useBaseUrl';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  Cog,
  Compass,
  Cpu,
  Crosshair,
  Film,
  Footprints,
  Gamepad2,
  Gauge,
  GitCompareArrows,
  Globe,
  Layers,
  LayoutGrid,
  Lock,
  Map,
  Move3d,
  Navigation,
  Route,
  Scale,
  ScanEye,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  Terminal,
  Timer,
  Wrench,
  Zap,
} from 'lucide-react';
import {BentoArt, type BentoArtVariant} from './BentoArt';
import styles from './styles.module.css';

type HardwareTier = 'browser' | 'cpu' | 'gpu' | 'real';
type FilterId = 'all' | HardwareTier;

type FlagshipBentoItem = {
  id: BentoArtVariant;
  span: 7 | 5;
  tone: 'blue' | 'teal' | 'violet';
  kicker: string;
  title: string;
  description: string;
  tag: string;
  to: string;
  icon: typeof Cpu;
  tiers: HardwareTier[];
};

type RolloutProject = {
  title: string;
  description: string;
  to: string;
  image: string;
  alt: string;
  tags: string[];
  tiers: HardwareTier[];
};

type TopicProject = {
  title: string;
  description: string;
  to: string;
  icon: typeof Cpu;
  tiers: HardwareTier[];
};

const tierIcons: Record<HardwareTier, typeof Globe> = {
  browser: Globe,
  cpu: Terminal,
  gpu: Zap,
  real: Wrench,
};

function TierBadges({
  tiers,
  labels,
}: {
  tiers: HardwareTier[];
  labels: Record<HardwareTier, string>;
}) {
  return (
    <div className={styles.tierRow}>
      {tiers.map(tier => {
        const Icon = tierIcons[tier];
        return (
          <span key={tier} className={`${styles.tierBadge} ${styles[`tier_${tier}`]}`}>
            <Icon size={12} strokeWidth={2.2} aria-hidden="true" />
            <span>{labels[tier]}</span>
          </span>
        );
      })}
    </div>
  );
}

function RolloutCard({
  project,
  tierLabels,
  rolloutLabel,
}: {
  project: RolloutProject;
  tierLabels: Record<HardwareTier, string>;
  rolloutLabel: string;
}) {
  const imgSrc = useBaseUrl(project.image);
  return (
    <Link className={styles.card} to={project.to}>
      <div className={styles.visual}>
        <img src={imgSrc} alt={project.alt} width="640" height="480" loading="lazy" />
        <span className={styles.rolloutBadge}>
          <Film size={12} strokeWidth={2.2} aria-hidden="true" />
          <span>{rolloutLabel}</span>
        </span>
      </div>
      <div className={styles.body}>
        <TierBadges tiers={project.tiers} labels={tierLabels} />
        <h4>{project.title}</h4>
        <p className={styles.description}>{project.description}</p>
        <div className={styles.bottom}>
          <span>{project.tags.join(' · ')}</span>
          <ArrowUpRight size={19} aria-hidden="true" />
        </div>
      </div>
    </Link>
  );
}

export default function HomepageProjects(): React.JSX.Element {
  const [activeFilter, setActiveFilter] = useState<FilterId>('all');

  const tierLabels: Record<HardwareTier, string> = {
    browser: translate({id: 'home.tier.browser', message: '浏览器零配置'}),
    cpu: translate({id: 'home.tier.cpu', message: '纯 CPU'}),
    gpu: translate({id: 'home.tier.gpu', message: '单卡 GPU'}),
    real: translate({id: 'home.tier.real', message: '真机'}),
  };

  // Tier 1: 4 asymmetric Bento flagship cards (7+5 / 5+7 when unfiltered).
  const flagships: FlagshipBentoItem[] = [
    {
      id: 'labs',
      span: 7,
      tone: 'blue',
      kicker: translate({id: 'home.bento.labsKicker', message: '游乐场入口 · /labs'}),
      title: translate({id: 'home.bento.labsTitle', message: '21 个交互实验室游乐场'}),
      description: translate({
        id: 'home.bento.labsDesc',
        message: '一站汇集安全闯关与异步 RUA 时延、VLA 动作分块与三频时序、LIPM 抗推平衡、SysID 标定、MPC / MPPI、VLN 拓扑、全身协同 IK 与强化学习微沙盒，支持卡片直达锚点与本地探索打卡。',
      }),
      tag: translate({id: 'home.bento.labsTag', message: '21 个交互组件 · 零配置即玩'}),
      to: '/labs',
      icon: LayoutGrid,
      tiers: ['browser'],
    },
    {
      id: 'simulation',
      span: 5,
      tone: 'teal',
      kicker: translate({id: 'home.bento.simKicker', message: 'WebGL 3D · MuJoCo WASM'}),
      title: translate({id: 'home.more.simLabTitle', message: '在线仿真实验室'}),
      description: translate({
        id: 'home.more.simLabShort',
        message: '免安装操控 7 款 MuJoCo WASM 机器人（Quaddle / Go2 / G1 / H1 / H1-2 / Pupper / MicroDuck）。',
      }),
      tag: translate({id: 'home.bento.simTag', message: '7 款机器人 · 外力推撞'}),
      to: '/simulation',
      icon: Gamepad2,
      tiers: ['browser'],
    },
    {
      id: 'rua',
      span: 5,
      tone: 'teal',
      kicker: translate({id: 'home.bento.ruaKicker', message: '理论主线 · 10 篇'}),
      title: translate({id: 'home.bento.ruaTitle', message: 'RUA & Agentic 全栈（0–9 章）'}),
      description: translate({
        id: 'home.bento.ruaDesc',
        message: '打通从 VLA 到 RUA 范式、低延迟运行时、ROS 2 MCP、多机协同、ReKep 约束规划、实时 Harness 基准、SafeVLA / CBF-QP 纵深防御到失败归因与共形预测主动求助。',
      }),
      tag: translate({id: 'home.bento.ruaTag', message: '0–9 章 · 安全护栏、MCP 与共形校准'}),
      to: '/docs/foundations/agentic-robotics/intro',
      icon: ShieldCheck,
      tiers: ['browser', 'cpu'],
    },
    {
      id: 'vla',
      span: 7,
      tone: 'violet',
      kicker: translate({id: 'home.bento.vlaKicker', message: '端到端策略 · 24 章 + 导读'}),
      title: translate({id: 'home.more.vlaTitle', message: 'VLA 24 章与端侧三频部署'}),
      description: translate({
        id: 'home.more.vlaShort',
        message: '贯通 15–24 章双臂、跨本体、视触觉、软体、空间推理、RL 后训练、3D 记忆、自适应分块、推理加速与量化（VLA-Cache / BitVLA / Spec-VLA）及快速流匹配与一致性蒸馏（Consistency Policy / OneDP / FlowPolicy / ManiFlow），内置 RTC 与三频交互台。',
      }),
      tag: translate({id: 'home.bento.vlaTag', message: '1 / 50 / 500 Hz · SPSC & RTC'}),
      to: '/docs/foundations/vla/edge-deployment-and-tri-rate-architecture',
      icon: Layers,
      tiers: ['browser', 'cpu', 'gpu'],
    },
  ];

  // Tier 2: 3 simulation rollout poster cards.
  const projects: RolloutProject[] = [
    {
      title: translate({id: 'home.proj.g1Title', message: 'Unitree G1 人形运控实战'}),
      description: translate({
        id: 'home.proj.g1Short',
        message: '16 项奖励、万轮 PPO、Sim2Sim 与 50 Hz 浏览器 LSTM。',
      }),
      to: '/docs/practices/humanoid/unitree-g1',
      image: '/img/unitree-g1-poster.webp',
      alt: translate({id: 'home.proj.g1Alt', message: 'Unitree G1 双足人形机器人在 MuJoCo 仿真中行走'}),
      tags: ['12-DoF LSTM', 'Sim2Sim'],
      tiers: ['browser', 'gpu'],
    },
    {
      title: translate({message: 'MicroDuck 双足机器人'}),
      description: translate({
        id: 'home.proj.duckShort',
        message: 'MuJoCo Warp 并行 PPO，12 步课程学会跳墙与起身。',
      }),
      to: '/docs/practices/humanoid/microduck-rl',
      image: '/img/microduck-poster.webp',
      alt: translate({message: 'MicroDuck 双足机器人在 MuJoCo 仿真中行走'}),
      tags: ['MuJoCo Warp', 'PPO · ROCm / CUDA'],
      tiers: ['gpu'],
    },
    {
      title: translate({message: 'ACT 双臂操作训练'}),
      description: translate({
        id: 'home.proj.actShort',
        message: 'ALOHA 示教数据训练动作分块策略并闭环评测。',
      }),
      to: '/docs/practices/vla/act',
      image: '/img/act-poster.webp',
      alt: translate({message: 'ALOHA 双臂机器人操作任务仿真'}),
      tags: ['ACT', 'ALOHA'],
      tiers: ['gpu'],
    },
  ];

  // Tier 3: 21 symmetric directory cards (all=21 / browser=14 / cpu=18 / gpu=6 / real=6 — zero orphans).
  const topics: TopicProject[] = [
    {
      title: translate({id: 'home.more.ruaTitle', message: 'RUA 机械臂 MCP 沙盒'}),
      description: translate({
        id: 'home.more.ruaShort',
        message: '纯 Python 3 零依赖 20 Hz 抓放沙盒，含 25 项确定性单测、制动限速、UNKNOWN_STATE 隔离与交互演示台。',
      }),
      to: '/docs/practices/robot-arm/rua-mcp-sandbox',
      icon: ShieldCheck,
      tiers: ['browser', 'cpu'],
    },
    {
      title: translate({id: 'home.more.mobileTitle', message: '移动操作与自主导航（SLAM / VLN）'}),
      description: translate({
        id: 'home.more.mobileDesc',
        message: '串联 SLAM + Nav2、纯 CPU MPC / MPPI 避障（14 项单测）、VLN 与基础模型前沿（NaVILA / Uni-NaVid / StreamVLN / InternVLA-N1）、拓扑防死循环（12 项单测）、传感器同步标定（15 项单测）、全身协同 IK（13 项单测 + 交互台）与 RUA 编排。',
      }),
      to: '/docs/practices/mobile-manipulation/placeholder',
      icon: Compass,
      tiers: ['browser', 'cpu', 'gpu'],
    },
    {
      title: translate({id: 'home.more.bimanualTitle', message: '双臂协同阻抗与内力沙盒'}),
      description: translate({
        id: 'home.more.bimanualShort',
        message: '纯标准库 500 Hz 6-DoF 闭链沙盒与网页交互台，含 11 项单测、加权伪逆缩放不变性、内力钳位与滑移救援。',
      }),
      to: '/docs/practices/robot-arm/bimanual-impedance-sandbox',
      icon: Scale,
      tiers: ['browser', 'cpu'],
    },
    {
      title: translate({id: 'home.more.rekepTitle', message: 'ReKep 2D 关系关键点约束沙盒'}),
      description: translate({
        id: 'home.more.rekepShort',
        message: '纯标准库 13 项单测 + RekepConstraintPlayground 交互台，验证 SE(2) 刚体附着、阻尼 LM 防隧穿绕障、冲突拒收与有界回溯。',
      }),
      to: '/docs/practices/robot-arm/rekep-constraint-sandbox',
      icon: Crosshair,
      tiers: ['browser', 'cpu'],
    },
    {
      title: translate({id: 'home.more.safetyEnvelopeTitle', message: '协作机器人物理安全包络沙盒'}),
      description: translate({
        id: 'home.more.safetyEnvelopeShort',
        message: '纯标准库 16 项单测 + SafetyEnvelopePlayground 交互台，验证 SSM 闭式反解、碰撞力/压强与夹挤、减速度违背与免节流急停复位。',
      }),
      to: '/docs/practices/robot-arm/safety-envelope-sandbox',
      icon: ShieldAlert,
      tiers: ['browser', 'cpu'],
    },
    {
      title: translate({id: 'home.more.cbfTitle', message: 'CBF-QP 实时安全滤波沙盒'}),
      description: translate({
        id: 'home.more.cbfShort',
        message: '纯标准库 12 项单测 + CbfSafetyFilterPlayground 交互台，验证 100 Hz 2D 速度级 CBF-QP 前向不变性、对称鞍点死锁与漂移饱和不可行 fail-closed 制动。',
      }),
      to: '/docs/practices/robot-arm/cbf-safety-filter-sandbox',
      icon: Lock,
      tiers: ['browser', 'cpu'],
    },
    {
      title: translate({id: 'home.more.asyncRuaTitle', message: '异步 RUA 时延评测沙盒'}),
      description: translate({
        id: 'home.more.asyncRuaShort',
        message: '纯标准库 100 Hz 合成基准、12 项单测 + AsyncRuaLatencyPlayground 交互台，对比串行阻塞、3D 卸载与 QuickSpotter 异步解耦在四档 γ 漂移、抖动隔离与帧过期下的急停表现。',
      }),
      to: '/docs/practices/robot-arm/async-rua-latency-sandbox',
      icon: Timer,
      tiers: ['browser', 'cpu'],
    },
    {
      title: translate({id: 'home.more.conformalTitle', message: '共形预测主动求助沙盒'}),
      description: translate({
        id: 'home.more.conformalShort',
        message: '纯标准库 KnowNo 风格 Split Conformal 沙盒与 12 项单测，验证 Decimal 精确分位数秩、k > n 保守兜底、空集 fail-closed 拒回退 argmax 与分布漂移重校准。',
      }),
      to: '/docs/practices/robot-arm/conformal-abstention-sandbox',
      icon: CheckCircle2,
      tiers: ['cpu'],
    },
    {
      title: translate({id: 'home.more.lipmTitle', message: 'LIPM 抗推平衡与交互实验室'}),
      description: translate({
        id: 'home.more.lipmShort',
        message: '纯标准库 12 项单测 + 网页交互台，验证 DCM 捕获点、CMP 髋策略、延迟 Hopf 失稳与摩擦锥。',
      }),
      to: '/docs/practices/humanoid/balance-control/lipm-sandbox',
      icon: Activity,
      tiers: ['browser', 'cpu'],
    },
    {
      title: translate({id: 'home.more.vlnTopoTitle', message: 'VLN 拓扑规划防死循环沙盒'}),
      description: translate({
        id: 'home.more.vlnTopoShort',
        message: '纯标准库 12 项单测 + VlnTopoPlayground 网页交互台，验证动态封路重规划、访问惩罚前沿打分、成环守卫与诚实停机。',
      }),
      to: '/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox',
      icon: Route,
      tiers: ['browser', 'cpu'],
    },
    {
      title: translate({id: 'home.more.mpcNavTitle', message: 'MPC / MPPI 避障跟踪沙盒'}),
      description: translate({
        id: 'home.more.mpcNavShort',
        message: '纯标准库 2D 独轮车 RK2、14 项单测 + MpcNavPlayground 交互台，验证速度/加速度硬约束、动态障碍、MPPI / CEM 与短视陷阱、双峰回退及 fail-closed 停机。',
      }),
      to: '/docs/practices/mobile-manipulation/navigation-basics/mpc-sandbox',
      icon: Navigation,
      tiers: ['browser', 'cpu'],
    },
    {
      title: translate({id: 'home.more.wholeBodyIkTitle', message: '全身协同 IK 零空间沙盒'}),
      description: translate({
        id: 'home.more.wholeBodyIkShort',
        message: '纯标准库平面 6-DoF 全身雅可比、13 项单测 + WholeBodyIkPlayground 交互台，验证加权 DLS 阻尼保护、Jacobi 奇异值可操作度、关节限位回避与 λ > 0 任务泄漏恒等式。',
      }),
      to: '/docs/practices/mobile-manipulation/mobile-manip-demo/whole-body-ik-sandbox',
      icon: Move3d,
      tiers: ['browser', 'cpu'],
    },
    {
      title: translate({id: 'home.more.sysidTitle', message: 'SysID 执行器辨识与校准沙盒'}),
      description: translate({
        id: 'home.more.sysidShort',
        message: '纯标准库 10 项单测 + SysidActuatorPlayground 网页交互台，验证 ZOH 中点对齐、饱和掩码、Jacobi 条件数诊断、延迟扫描与欠激励拒标。',
      }),
      to: '/docs/practices/quadruped/sim2real-guide/sysid-sandbox',
      icon: Gauge,
      tiers: ['browser', 'cpu'],
    },
    {
      title: translate({id: 'home.more.roadmapTitle', message: '具身智能技术路线全景图'}),
      description: translate({
        id: 'home.more.roadmapShort',
        message: 'L0–L3 分层架构全景图、四档硬件门槛渐进路径与全站核心专题速查表，直达理论底座、交互台、沙盒与多载体实战。',
      }),
      to: '/docs/overview/embodied-ai-roadmap',
      icon: Map,
      tiers: ['browser', 'cpu', 'gpu', 'real'],
    },
    {
      title: translate({id: 'home.more.debugTitle', message: '具身策略调试与失效诊断手册'}),
      description: translate({
        id: 'home.more.debugShort',
        message: '面向震荡、空抓、长程忘步、Sim2Real 失稳与奖励作弊的分诊决策树及最小隔离实验。',
      }),
      to: '/docs/overview/embodied-debugging-playbook',
      icon: Stethoscope,
      tiers: ['cpu', 'gpu', 'real'],
    },
    {
      title: translate({id: 'home.more.tactileSimTitle', message: '视触觉仿真引擎与开源触觉皮肤'}),
      description: translate({
        id: 'home.more.tactileSimShort',
        message: '拆解 TACTO、Taxim、GPU IPC 软体联合仿真 TacEx 与无胶快换磁感应皮肤 AnySkin 的保真度—吞吐权衡、选型矩阵与漂移排错清单。',
      }),
      to: '/docs/foundations/perception/tactile-simulation-and-skins',
      icon: ScanEye,
      tiers: ['cpu', 'gpu', 'real'],
    },
    {
      title: translate({id: 'home.more.agileParkourTitle', message: '感知跑酷与柔顺上肢交互前沿'}),
      description: translate({
        id: 'home.more.agileParkourShort',
        message: '串联 Extreme Parkour、PHP 深度视觉跑酷、KungfuBot / PBHC 物理自适应跟踪与 GentleHumanoid 上肢弹簧阻抗柔顺安全交互。',
      }),
      to: '/docs/practices/humanoid/motion-tracking/agile-parkour-and-compliance',
      icon: Footprints,
      tiers: ['gpu', 'real'],
    },
    {
      title: translate({id: 'home.more.sim2simTitle', message: '四足 Sim2Sim / Sim2Real 验证手册'}),
      description: translate({
        id: 'home.more.sim2simShort',
        message: '对齐关节映射、四元数、FIFO 延迟与三层 ONNX 校验，衔接上机安全与分级急停清单。',
      }),
      to: '/docs/practices/quadruped/sim2sim/placeholder',
      icon: GitCompareArrows,
      tiers: ['cpu', 'real'],
    },
    {
      title: translate({id: 'home.more.go2Title', message: 'Go2 四足运控 · MJX（ROCm / CUDA）'}),
      description: translate({
        id: 'home.more.go2Desc',
        message: '8 GB 显存可训，R9700（ROCm 10.2）约 4.5h 满训并直通官方 C++ Sim2Sim 栈。',
      }),
      to: '/docs/practices/amd/unitree-rl-mjx',
      icon: Cpu,
      tiers: ['gpu'],
    },
    {
      title: translate({id: 'home.more.cs123Title', message: '从 0 到 1 搭建四足机器人（CS123）'}),
      description: translate({
        id: 'home.more.cs123Short',
        message: '8 章完整闭环：PD、正逆运动学、步态到视觉追球',
      }),
      to: '/docs/practices/quadruped/cs123/intro',
      icon: Bot,
      tiers: ['browser', 'cpu'],
    },
    {
      title: translate({message: 'SO-101 + LeRobot 真机实践'}),
      description: translate({
        id: 'home.more.so101Short',
        message: '硬件连通、串口检查、最小控制回路与 LeRobot 动作回放。',
      }),
      to: '/docs/practices/robot-arm/data-collection/so101-lerobot-real',
      icon: Cog,
      tiers: ['real'],
    },
  ];

  const rolloutLabel = translate({id: 'home.bento.simRolloutBadge', message: '仿真回放'});

  const allItems = [...flagships, ...projects, ...topics];
  const matches = (item: {tiers: HardwareTier[]}) =>
    activeFilter === 'all' || item.tiers.includes(activeFilter);
  const visibleFlagships = flagships.filter(matches);
  const visibleProjects = projects.filter(matches);
  const visibleTopics = topics.filter(matches);
  const totalCount = allItems.length;
  const shownCount = visibleFlagships.length + visibleProjects.length + visibleTopics.length;

  const counts: Record<FilterId, number> = {
    all: totalCount,
    browser: allItems.filter(item => item.tiers.includes('browser')).length,
    cpu: allItems.filter(item => item.tiers.includes('cpu')).length,
    gpu: allItems.filter(item => item.tiers.includes('gpu')).length,
    real: allItems.filter(item => item.tiers.includes('real')).length,
  };

  const filters: Array<{id: FilterId; label: string; icon?: typeof Globe}> = [
    {id: 'all', label: translate({id: 'home.proj.filterAll', message: '全部'})},
    {id: 'browser', label: tierLabels.browser, icon: Globe},
    {id: 'cpu', label: tierLabels.cpu, icon: Terminal},
    {id: 'gpu', label: tierLabels.gpu, icon: Zap},
    {id: 'real', label: tierLabels.real, icon: Wrench},
  ];

  const isFiltered = activeFilter !== 'all';
  // Choose balanced column count for directory cards so every filter stays orphan-free.
  const topicCols: '1' | '2' | '3' =
    visibleTopics.length === 1
      ? '1'
      : activeFilter === 'all' || visibleTopics.length % 3 === 0
        ? '3'
        : '2';

  return (
    <section className={styles.projects} aria-labelledby="homepage-projects-title">
      <div className="home-container">
        <div className="home-section-heading">
          <div>
            <p className="section-kicker">{translate({message: '精选实战'})}</p>
            <h2 id="homepage-projects-title">
              {translate({id: 'home.proj.heading', message: '直接看代表项目，挑一个动手跑。'})}
            </h2>
          </div>
          <Link className="site-text-link" to="/practices">
            {translate({message: '查看全部项目'})}
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
        </div>

        <div className={styles.filterBar}>
          <div
            className={styles.filterGroup}
            role="group"
            aria-label={translate({id: 'home.proj.filterAria', message: '按硬件门槛筛选项目'})}
          >
            {filters.map(({id, label, icon: FilterIcon}) => {
              const isActive = activeFilter === id;
              return (
                <button
                  key={id}
                  type="button"
                  className={isActive ? styles.filterPillActive : styles.filterPill}
                  aria-pressed={isActive}
                  onClick={() => setActiveFilter(id)}
                >
                  {FilterIcon && <FilterIcon size={14} strokeWidth={2.1} aria-hidden="true" />}
                  <span>{label}</span>
                  <span className={styles.filterCount}>{counts[id]}</span>
                </button>
              );
            })}
          </div>
          <p className={styles.filterStatus} role="status" aria-live="polite" aria-atomic="true">
            {translate(
              {id: 'home.proj.filterStatus', message: '显示 {shown} / {total} 个项目'},
              {shown: String(shownCount), total: String(totalCount)},
            )}
          </p>
        </div>

        {/* Tier 1: 12-column asymmetric flagship Bento showcase */}
        {visibleFlagships.length > 0 && (
          <div
            className={`${styles.bentoGrid} ${isFiltered ? styles.bentoGridFiltered : ''}`}
            data-count={String(visibleFlagships.length)}
          >
            {visibleFlagships.map(item => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.id}
                  to={item.to}
                  className={`${styles.bentoCard} ${styles[`bentoTone_${item.tone}`]} ${
                    item.span === 7 ? styles.bentoSpan7 : styles.bentoSpan5
                  }`}
                >
                  <div className={styles.bentoVisual}>
                    <BentoArt variant={item.id} />
                  </div>
                  <div className={styles.bentoBody}>
                    <div className={styles.bentoMetaRow}>
                      <span className={styles.bentoKicker}>
                        <Icon size={13} strokeWidth={2.2} aria-hidden="true" />
                        <span>{item.kicker}</span>
                      </span>
                      <TierBadges tiers={item.tiers} labels={tierLabels} />
                    </div>
                    <h3>{item.title}</h3>
                    <p className={styles.bentoDesc}>{item.description}</p>
                    <div className={styles.bentoBottom}>
                      <span>{item.tag}</span>
                      <ArrowUpRight className={styles.bentoArrow} size={19} aria-hidden="true" />
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}

        {/* Tier 2: 3 simulation rollout poster cards */}
        {visibleProjects.length > 0 && (
          <div className={styles.tierSection}>
            <div className={styles.subHeader}>
              <h3 id="bento-rollouts-title" className={styles.subTitle}>
                {translate({id: 'home.bento.rolloutHeading', message: '仿真策略回放精选'})}
              </h3>
              <p className={styles.subNote}>
                {translate({
                  id: 'home.bento.rolloutNote',
                  message: '以下封面均为仿真环境策略 rollout 画面，非真机实拍。',
                })}
              </p>
            </div>
            <div className={styles.grid} data-count={String(visibleProjects.length)}>
              {visibleProjects.map(project => (
                <RolloutCard
                  key={project.to}
                  project={project}
                  tierLabels={tierLabels}
                  rolloutLabel={rolloutLabel}
                />
              ))}
            </div>
          </div>
        )}

        {/* Tier 3: 21 symmetric directory cards (all=21 / browser=14 / cpu=18 / gpu=6 / real=6) */}
        {visibleTopics.length > 0 && (
          <div className={styles.tierSection}>
            <div className={styles.subHeader}>
              <h3 id="bento-directory-title" className={styles.subTitle}>
                {translate({id: 'home.bento.directoryHeading', message: '工程沙盒与专题手册'})}
              </h3>
              <p className={styles.subNote}>
                {translate({
                  id: 'home.bento.directoryNote',
                  message: '覆盖零依赖纯 CPU 沙盒、移动导航、控制辨识与真机验收清单。',
                })}
              </p>
            </div>
            <div className={styles.moreProjects} data-cols={topicCols}>
              {visibleTopics.map(({title, description, to, icon: Icon, tiers}) => (
                <Link className={styles.moreCard} key={to} to={to}>
                  <span className={styles.moreIcon}>
                    <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <div className={styles.moreBody}>
                    <TierBadges tiers={tiers} labels={tierLabels} />
                    <h4>{title}</h4>
                    <p>{description}</p>
                  </div>
                  <ArrowUpRight className={styles.moreArrow} size={17} aria-hidden="true" />
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
