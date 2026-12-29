import {translate} from '@docusaurus/Translate';
import React, {useRef, useState} from 'react';
import Link from '@docusaurus/Link';
import {ArrowUpRight, Compass, Brain, Wrench, Cpu, Globe, Terminal, Zap} from 'lucide-react';
import styles from './styles.module.css';

type HardwareTier = 'browser' | 'cpu' | 'gpu' | 'real';

type Step = {
  step: string;
  title: string;
  outcome: string;
  meta: string;
  tone: HardwareTier;
  to: string;
};

type PathItem = {
  id: string;
  label: string;
  hint: string;
  icon: typeof Compass;
  steps: Step[];
};

const tierIcons: Record<HardwareTier, typeof Globe> = {
  browser: Globe,
  cpu: Terminal,
  gpu: Zap,
  real: Wrench,
};

export default function HomepageFeatures(): React.JSX.Element {
  const [selected, setSelected] = useState('beginner');
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const paths: PathItem[] = [
    {
      id: 'beginner',
      label: translate({id: 'path.beginner.label', message: '零基础入门'}),
      hint: translate({id: 'path.beginner.hint', message: '无需显卡 · 先玩再学'}),
      icon: Compass,
      steps: [
        {
          step: '01',
          title: translate({id: 'path.beginner.s1Title', message: '3 分钟玩在线仿真'}),
          outcome: translate({id: 'path.beginner.s1Desc', message: '操控 G1 / Go2 / 小黄鸭并体验外力推撞'}),
          meta: translate({id: 'path.meta.browser', message: '零配置 · 浏览器'}),
          tone: 'browser',
          to: '/simulation',
        },
        {
          step: '02',
          title: translate({id: 'path.beginner.s2Title', message: '速览具身导论'}),
          outcome: translate({id: 'path.beginner.s2Desc', message: '用 20 分钟看清任务、载体与技术栈'}),
          meta: translate({id: 'path.meta.read', message: '浏览器 · 图文导读'}),
          tone: 'browser',
          to: '/docs/introduction/intro',
        },
        {
          step: '03',
          title: translate({id: 'path.beginner.s3Title', message: '从 0 搭第一台四足'}),
          outcome: translate({id: 'path.beginner.s3Desc', message: '配交互式 PD / FK / IK 跑通完整控制闭环'}),
          meta: translate({id: 'path.meta.cpu', message: '纯 CPU · 本地可跑'}),
          tone: 'cpu',
          to: '/docs/practices/quadruped/cs123/intro',
        },
      ],
    },
    {
      id: 'algo',
      label: translate({id: 'path.algo.label', message: '算法 / AI 转具身'}),
      hint: translate({id: 'path.algo.hint', message: '有 PyTorch 基础'}),
      icon: Brain,
      steps: [
        {
          step: '01',
          title: translate({id: 'path.algo.vlaTitle', message: 'VLA 19 章系统导读'}),
          outcome: translate({id: 'path.algo.vlaDesc', message: '贯通 RT-1 / ACT / π₀.₅、三频部署与 SmolVLA / OpenVLA-OFT / GR00T N1 横评'}),
          meta: translate({id: 'path.meta.vlaGuide', message: '纯 CPU · 19 章主线'}),
          tone: 'cpu',
          to: '/docs/foundations/vla/vla-intro',
        },
        {
          step: '02',
          title: translate({id: 'path.algo.ruaTitle', message: 'RUA 智能体理论（8 篇）'}),
          outcome: translate({id: 'path.algo.ruaDesc', message: '第 0–7 章覆盖运行时安全围栏、闭环演化、ROS 2 原生 MCP、多机协同、CaP/MOKA/ReKep 约束规划与实时 Harness/RUABench'}),
          meta: translate({id: 'path.meta.ruaTheory', message: '纯 CPU · 理论主线'}),
          tone: 'cpu',
          to: '/docs/foundations/agentic-robotics/intro',
        },
        {
          step: '03',
          title: translate({id: 'path.algo.s2Title', message: '复现 Unitree G1 人形运控'}),
          outcome: translate({id: 'path.algo.s2Desc', message: '拆解 16 项奖励、万轮 PPO 与 Sim2Sim'}),
          meta: translate({id: 'path.meta.gpu', message: '进阶 · 单卡 GPU'}),
          tone: 'gpu',
          to: '/docs/practices/humanoid/unitree-g1',
        },
      ],
    },
    {
      id: 'hardware',
      label: translate({id: 'path.hw.label', message: '硬件 / 控制转具身'}),
      hint: translate({id: 'path.hw.hint', message: '懂机械或嵌入式'}),
      icon: Wrench,
      steps: [
        {
          step: '01',
          title: translate({id: 'path.hw.s1Title', message: '把控制直觉接到 RL'}),
          outcome: translate({id: 'path.hw.s1Desc', message: '看懂奖励、策略网络与并行仿真训练'}),
          meta: translate({id: 'path.meta.rl', message: '纯 CPU · RL 入门'}),
          tone: 'cpu',
          to: '/docs/foundations/rl-for-robotics/intro',
        },
        {
          step: '02',
          title: translate({id: 'path.hw.sim2realTitle', message: '四足 Sim2Real 部署指南'}),
          outcome: translate({id: 'path.hw.sim2realDesc', message: '核查关节顺序、极性零位、通信延迟与 L0–L3 分级急停验收'}),
          meta: translate({id: 'path.meta.sim2real', message: '真机 · 上机清单'}),
          tone: 'real',
          to: '/docs/practices/quadruped/sim2real-guide/placeholder',
        },
        {
          step: '03',
          title: translate({id: 'path.hw.s3Title', message: 'SO-101 + LeRobot 真机'}),
          outcome: translate({id: 'path.hw.s3Desc', message: '完成机械臂连通、遥操作数采与回放'}),
          meta: translate({id: 'path.meta.real', message: '真机 · 低成本套件'}),
          tone: 'real',
          to: '/docs/practices/robot-arm/data-collection/so101-lerobot-real',
        },
      ],
    },
    {
      id: 'amd',
      label: translate({id: 'path.amd.label', message: 'AMD / 云算力'}),
      hint: translate({id: 'path.amd.hint', message: 'ROCm 或免费云端'}),
      icon: Cpu,
      steps: [
        {
          step: '01',
          title: translate({id: 'path.amd.s1Title', message: '打开 AUP 云算力环境'}),
          outcome: translate({id: 'path.amd.s1Desc', message: '浏览器直连 JupyterHub 与 ROCm'}),
          meta: translate({id: 'path.meta.cloud', message: '浏览器 · 云端免装'}),
          tone: 'browser',
          to: '/docs/practices/amd/aup-learning-cloud',
        },
        {
          step: '02',
          title: translate({id: 'path.amd.mjxTitle', message: 'Go2 四足 MJX（ROCm 10.2）'}),
          outcome: translate({id: 'path.amd.mjxDesc', message: '8 GB 显存可训，R9700 约 4.5h 满训收敛'}),
          meta: translate({id: 'path.meta.rocm', message: '单卡 GPU · ROCm / CUDA'}),
          tone: 'gpu',
          to: '/docs/practices/amd/unitree-rl-mjx',
        },
        {
          step: '03',
          title: translate({id: 'path.amd.duckTitle', message: 'MicroDuck RL · AMD ROCm'}),
          outcome: translate({id: 'path.amd.duckDesc', message: '在 R9700 编译 MuJoCo Warp，修复动态接触并训练双足 PPO'}),
          meta: translate({id: 'path.meta.rocm2', message: '单卡 GPU · Radeon'}),
          tone: 'gpu',
          to: '/docs/practices/amd/microduck-rl',
        },
      ],
    },
  ];

  const current = paths.find(item => item.id === selected) ?? paths[0];

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const count = paths.length;
    let nextIdx: number | null = null;
    if (event.key === 'ArrowRight') nextIdx = (idx + 1) % count;
    else if (event.key === 'ArrowLeft') nextIdx = (idx - 1 + count) % count;
    else if (event.key === 'Home') nextIdx = 0;
    else if (event.key === 'End') nextIdx = count - 1;
    if (nextIdx === null) return;
    event.preventDefault();
    setSelected(paths[nextIdx].id);
    tabRefs.current[nextIdx]?.focus();
  };

  return (
    <section className={styles.features} aria-labelledby="learning-title">
      <div className="home-container">
        <div className={styles.header}>
          <div>
            <p className="section-kicker">{translate({id: 'path.kicker', message: '30 秒选起点'})}</p>
            <h2 id="learning-title">{translate({id: 'path.title', message: '按你的背景，直接开始第一步。'})}</h2>
          </div>
          <div className={styles.tabs} role="tablist" aria-label={translate({id: 'path.tabsAria', message: '选择学习背景'})}>
            {paths.map((item, idx) => {
              const Icon = item.icon;
              const isActive = item.id === current.id;
              return (
                <button
                  key={item.id}
                  ref={el => { tabRefs.current[idx] = el; }}
                  id={`path-tab-${item.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-controls="path-panel"
                  tabIndex={isActive ? 0 : -1}
                  className={isActive ? styles.tabActive : styles.tab}
                  onClick={() => setSelected(item.id)}
                  onKeyDown={event => handleTabKeyDown(event, idx)}
                >
                  <Icon size={17} aria-hidden="true" />
                  <span>
                    <strong>{item.label}</strong>
                    <small>{item.hint}</small>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div
          className={styles.stepGrid}
          role="tabpanel"
          id="path-panel"
          aria-labelledby={`path-tab-${current.id}`}
        >
          {current.steps.map(step => {
            const TierIcon = tierIcons[step.tone];
            return (
              <Link key={step.to} to={step.to} className={styles.stepCard}>
                <div className={styles.stepTop}>
                  <span className={styles.stepNum}>{step.step}</span>
                  <span className={`${styles.badge} ${styles[`badge_${step.tone}`]}`}>
                    <TierIcon size={13} strokeWidth={2.1} aria-hidden="true" />
                    <span>{step.meta}</span>
                  </span>
                </div>
                <h3>{step.title}</h3>
                <p>{step.outcome}</p>
                <span className={styles.stepLink}>
                  {translate({id: 'path.go', message: '立即开始'})}
                  <ArrowUpRight size={16} aria-hidden="true" />
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
