import {translate} from '@docusaurus/Translate';
import React, {useState} from 'react';
import Link from '@docusaurus/Link';
import useBaseUrl from '@docusaurus/useBaseUrl';
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  Cog,
  Compass,
  Cpu,
  Gamepad2,
  GitCompareArrows,
  Globe,
  Layers,
  ShieldCheck,
  Terminal,
  Wrench,
  Zap,
} from 'lucide-react';
import styles from './styles.module.css';

type HardwareTier = 'browser' | 'cpu' | 'gpu' | 'real';
type FilterId = 'all' | HardwareTier;

type FlagshipProject = {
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

function TierBadges({tiers, labels}: {tiers: HardwareTier[]; labels: Record<HardwareTier, string>}) {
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

function ProjectCard({
  project,
  tierLabels,
}: {
  project: FlagshipProject;
  tierLabels: Record<HardwareTier, string>;
}) {
  const imgSrc = useBaseUrl(project.image);
  return (
    <Link className={styles.card} to={project.to}>
      <div className={styles.visual}>
        <img src={imgSrc} alt={project.alt} width="640" height="480" loading="lazy" />
      </div>
      <div className={styles.body}>
        <TierBadges tiers={project.tiers} labels={tierLabels} />
        <h3>{project.title}</h3>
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

  const projects: FlagshipProject[] = [
    {
      title: translate({id: 'home.proj.g1Title', message: 'Unitree G1 人形运控实战'}),
      description: translate({id: 'home.proj.g1Short', message: '16 项奖励、万轮 PPO、Sim2Sim 与 50 Hz 浏览器 LSTM。'}),
      to: '/docs/practices/humanoid/unitree-g1',
      image: '/img/unitree-g1-poster.webp',
      alt: translate({id: 'home.proj.g1Alt', message: 'Unitree G1 双足人形机器人在 MuJoCo 仿真中行走'}),
      tags: ['12-DoF LSTM', 'Sim2Sim'],
      tiers: ['browser', 'gpu'],
    },
    {
      title: translate({message: 'MicroDuck 双足机器人'}),
      description: translate({id: 'home.proj.duckShort', message: 'MuJoCo Warp 并行 PPO，12 步课程学会跳墙与起身。'}),
      to: '/docs/practices/humanoid/microduck-rl',
      image: '/img/microduck-poster.webp',
      alt: translate({message: 'MicroDuck 双足机器人在 MuJoCo 仿真中行走'}),
      tags: ['MuJoCo Warp', 'PPO · ROCm / CUDA'],
      tiers: ['gpu'],
    },
    {
      title: translate({message: 'ACT 双臂操作训练'}),
      description: translate({id: 'home.proj.actShort', message: 'ALOHA 示教数据训练动作分块策略并闭环评测。'}),
      to: '/docs/practices/vla/act',
      image: '/img/act-poster.webp',
      alt: translate({message: 'ALOHA 双臂机器人操作任务仿真'}),
      tags: ['ACT', 'ALOHA'],
      tiers: ['gpu'],
    },
  ];

  const topics: TopicProject[] = [
    {
      title: translate({id: 'home.more.ruaTitle', message: 'RUA 机械臂 MCP 沙盒'}),
      description: translate({id: 'home.more.ruaShort', message: '纯 Python 3 标准库零依赖 20 Hz 抓放沙盒，含 25 项确定性单测、制动限速与 UNKNOWN_STATE 隔离。'}),
      to: '/docs/practices/robot-arm/rua-mcp-sandbox',
      icon: ShieldCheck,
      tiers: ['cpu'],
    },
    {
      title: translate({id: 'home.more.vlaTitle', message: 'VLA 14 章与端侧三频部署'}),
      description: translate({id: 'home.more.vlaShort', message: '覆盖 SmolVLA / OpenVLA-OFT / GR00T N1 横评，拆解 Agent 1 Hz / VLA 50 Hz / PD 500 Hz 异步解耦。'}),
      to: '/docs/foundations/vla/edge-deployment-and-tri-rate-architecture',
      icon: Layers,
      tiers: ['cpu', 'gpu'],
    },
    {
      title: translate({id: 'home.more.mobileTitle', message: '移动操作与自主导航（SLAM / VLN）'}),
      description: translate({id: 'home.more.mobileDesc', message: '串联 SLAM + Nav2、视觉语言导航（VLN）、全身运动学耦合与 RUA 长程任务编排。'}),
      to: '/docs/practices/mobile-manipulation/placeholder',
      icon: Compass,
      tiers: ['cpu', 'gpu'],
    },
    {
      title: translate({id: 'home.more.sim2simTitle', message: '四足 Sim2Sim / Sim2Real 验证手册'}),
      description: translate({id: 'home.more.sim2simShort', message: '对齐关节映射、四元数、FIFO 延迟与三层 ONNX 校验，衔接上机安全与分级急停清单。'}),
      to: '/docs/practices/quadruped/sim2sim/placeholder',
      icon: GitCompareArrows,
      tiers: ['cpu', 'real'],
    },
    {
      title: translate({id: 'home.more.simLabTitle', message: '在线仿真实验室'}),
      description: translate({id: 'home.more.simLabShort', message: '免安装操控 7 款 MuJoCo WASM 机器人（Quaddle / Go2 / G1 / H1 / H1-2 / Pupper / MicroDuck）。'}),
      to: '/simulation',
      icon: Gamepad2,
      tiers: ['browser'],
    },
    {
      title: translate({id: 'home.more.go2Title', message: 'Go2 四足运控 · MJX（ROCm / CUDA）'}),
      description: translate({id: 'home.more.go2Desc', message: '8 GB 显存可训，R9700（ROCm 10.2）约 4.5h 满训并直通官方 C++ Sim2Sim 栈。'}),
      to: '/docs/practices/amd/unitree-rl-mjx',
      icon: Cpu,
      tiers: ['gpu'],
    },
    {
      title: translate({id: 'home.more.cs123Title', message: '从 0 到 1 搭建四足机器人（CS123）'}),
      description: translate({id: 'home.more.cs123Short', message: '8 章完整闭环：PD、正逆运动学、步态到视觉追球'}),
      to: '/docs/practices/quadruped/cs123/intro',
      icon: Bot,
      tiers: ['browser', 'cpu'],
    },
    {
      title: translate({message: 'SO-101 + LeRobot 真机实践'}),
      description: translate({id: 'home.more.so101Short', message: '硬件连通、串口检查、最小控制回路与 LeRobot 动作回放。'}),
      to: '/docs/practices/robot-arm/data-collection/so101-lerobot-real',
      icon: Cog,
      tiers: ['real'],
    },
  ];

  const allItems = [...projects, ...topics];
  const matches = (item: {tiers: HardwareTier[]}) => activeFilter === 'all' || item.tiers.includes(activeFilter);
  const visibleProjects = projects.filter(matches);
  const visibleTopics = topics.filter(matches);
  const totalCount = allItems.length;
  const shownCount = visibleProjects.length + visibleTopics.length;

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

  return (
    <section className={styles.projects} aria-labelledby="homepage-projects-title">
      <div className="home-container">
        <div className="home-section-heading">
          <div>
            <p className="section-kicker">{translate({message: '精选实战'})}</p>
            <h2 id="homepage-projects-title">{translate({id: 'home.proj.heading', message: '直接看代表项目，挑一个动手跑。'})}</h2>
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

        {visibleProjects.length > 0 && (
          <div className={styles.grid}>
            {visibleProjects.map(project => (
              <ProjectCard key={project.to} project={project} tierLabels={tierLabels} />
            ))}
          </div>
        )}

        {visibleTopics.length > 0 && (
          <div className={`${styles.moreProjects} ${visibleProjects.length === 0 ? styles.moreProjectsSolo : ''}`}>
            {visibleTopics.map(({title, description, to, icon: Icon, tiers}) => (
              <Link className={styles.moreCard} key={to} to={to}>
                <span className={styles.moreIcon}><Icon size={21} strokeWidth={1.7} aria-hidden="true" /></span>
                <div className={styles.moreBody}>
                  <TierBadges tiers={tiers} labels={tierLabels} />
                  <h3>{title}</h3>
                  <p>{description}</p>
                </div>
                <ArrowUpRight className={styles.moreArrow} size={18} aria-hidden="true" />
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
