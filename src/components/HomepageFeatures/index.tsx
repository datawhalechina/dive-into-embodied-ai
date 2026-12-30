import {translate} from '@docusaurus/Translate';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import Link from '@docusaurus/Link';
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  Brain,
  Check,
  Cloud,
  Code2,
  Compass,
  Cpu,
  Globe,
  History,
  Layers,
  Monitor,
  Navigation,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  BACKGROUND_OPTIONS,
  DEFAULT_QUIZ_ANSWERS,
  GOAL_OPTIONS,
  HARDWARE_OPTIONS,
  clearQuizState,
  loadQuizState,
  saveQuizState,
  scoreRoutes,
  type BackgroundId,
  type GoalId,
  type HardwareId,
  type HardwareTier,
  type QuizAnswers,
  type RouteId,
} from './quiz';
import styles from './styles.module.css';

type IconComp = typeof Compass;

const tierIcons: Record<HardwareTier, IconComp> = {
  browser: Globe,
  cpu: Terminal,
  gpu: Zap,
  real: Wrench,
};

const bgIcons: Record<BackgroundId, IconComp> = {
  beginner: Compass,
  algo: Brain,
  control: Wrench,
  software: Code2,
};

const hwIcons: Record<HardwareId, IconComp> = {
  browser: Globe,
  cpu: Monitor,
  nvidia: Zap,
  amd: Cloud,
  robot: Bot,
};

const goalIcons: Record<GoalId, IconComp> = {
  quadruped: Bot,
  vla: Layers,
  humanoid: Sparkles,
  agentic: Navigation,
  sim2real: ShieldCheck,
};

const routeIcons: Record<RouteId, IconComp> = {
  'zero-to-quadruped': Compass,
  'vla-manipulation': Layers,
  'humanoid-locomotion': Sparkles,
  'rua-agentic-nav': Navigation,
  'hardware-sim2real': Wrench,
  'amd-rocm-cloud': Cpu,
};

interface RouteCopy {
  label: string;
  tagline: string;
  steps: [
    {title: string; outcome: string; meta: string},
    {title: string; outcome: string; meta: string},
    {title: string; outcome: string; meta: string},
  ];
}

interface RadioGroupRowProps<T extends string> {
  groupId: string;
  stepTag: string;
  question: string;
  options: readonly T[];
  value: T;
  getOptionId: (id: T) => string;
  getIcon: (id: T) => IconComp;
  getLabel: (id: T) => string;
  getHint: (id: T) => string;
  onSelect: (id: T) => void;
}

function RadioGroupRow<T extends string>({
  groupId,
  stepTag,
  question,
  options,
  value,
  getOptionId,
  getIcon,
  getLabel,
  getHint,
  onSelect,
}: RadioGroupRowProps<T>) {
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const count = options.length;
    let nextIdx: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIdx = (idx + 1) % count;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIdx = (idx - 1 + count) % count;
    } else if (event.key === 'Home') {
      nextIdx = 0;
    } else if (event.key === 'End') {
      nextIdx = count - 1;
    }
    if (nextIdx === null) return;
    event.preventDefault();
    const nextValue = options[nextIdx];
    onSelect(nextValue);
    itemRefs.current[nextIdx]?.focus();
  };

  return (
    <div className={styles.questionBlock}>
      <div className={styles.questionHeader}>
        <span className={styles.questionStep}>{stepTag}</span>
        <h3 id={groupId} className={styles.questionTitle}>
          {question}
        </h3>
      </div>
      <div className={styles.radioGrid} role="radiogroup" aria-labelledby={groupId}>
        {options.map((opt, idx) => {
          const Icon = getIcon(opt);
          const checked = opt === value;
          return (
            <button
              key={opt}
              ref={el => {
                itemRefs.current[idx] = el;
              }}
              id={getOptionId(opt)}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked ? 0 : -1}
              className={checked ? styles.radioCardChecked : styles.radioCard}
              onClick={() => onSelect(opt)}
              onKeyDown={event => handleKeyDown(event, idx)}
            >
              <span className={styles.radioIcon}>
                <Icon size={16} strokeWidth={2} aria-hidden="true" />
              </span>
              <span className={styles.radioText}>
                <strong>{getLabel(opt)}</strong>
                <small>{getHint(opt)}</small>
              </span>
              <span className={styles.radioCheck} aria-hidden="true">
                {checked && <Check size={12} strokeWidth={3} />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function HomepageFeatures(): React.JSX.Element {
  const [answers, setAnswers] = useState<QuizAnswers>(DEFAULT_QUIZ_ANSWERS);
  const [restored, setRestored] = useState(false);

  // Restore saved quiz state only after hydration to avoid SSR mismatches.
  useEffect(() => {
    const saved = loadQuizState();
    if (saved) {
      setAnswers(saved.answers);
      setRestored(true);
    }
  }, []);

  const scored = useMemo(() => scoreRoutes(answers), [answers]);
  const top = scored[0];
  const alternatives = scored.slice(1, 3);

  const bgCopy: Record<BackgroundId, {label: string; hint: string}> = {
    beginner: {
      label: translate({id: 'quiz.bg.beginner.label', message: '零基础 / 刚入门'}),
      hint: translate({id: 'quiz.bg.beginner.hint', message: '先看直觉再学推导'}),
    },
    algo: {
      label: translate({id: 'quiz.bg.algo.label', message: '算法 / AI 方向'}),
      hint: translate({id: 'quiz.bg.algo.hint', message: '熟悉 PyTorch 与训练'}),
    },
    control: {
      label: translate({id: 'quiz.bg.control.label', message: '硬件 / 机械 / 控制'}),
      hint: translate({id: 'quiz.bg.control.hint', message: '懂电机、嵌入式或 PID'}),
    },
    software: {
      label: translate({id: 'quiz.bg.software.label', message: '软件 / 系统工程'}),
      hint: translate({id: 'quiz.bg.software.hint', message: '熟悉 Python / 后端'}),
    },
  };

  const hwCopy: Record<HardwareId, {label: string; hint: string}> = {
    browser: {
      label: translate({id: 'quiz.hw.browser.label', message: '仅浏览器'}),
      hint: translate({id: 'quiz.hw.browser.hint', message: '零配置即开即玩'}),
    },
    cpu: {
      label: translate({id: 'quiz.hw.cpu.label', message: '本地纯 CPU'}),
      hint: translate({id: 'quiz.hw.cpu.hint', message: '普通笔记本可跑'}),
    },
    nvidia: {
      label: translate({id: 'quiz.hw.nvidia.label', message: 'NVIDIA 显卡'}),
      hint: translate({id: 'quiz.hw.nvidia.hint', message: '单卡 CUDA ≥ 8 GB'}),
    },
    amd: {
      label: translate({id: 'quiz.hw.amd.label', message: 'AMD / 云算力'}),
      hint: translate({id: 'quiz.hw.amd.hint', message: 'ROCm 或 AUP 云端'}),
    },
    robot: {
      label: translate({id: 'quiz.hw.robot.label', message: '已有真机套件'}),
      hint: translate({id: 'quiz.hw.robot.hint', message: '机械臂或四足本体'}),
    },
  };

  const goalCopy: Record<GoalId, {label: string; hint: string}> = {
    quadruped: {
      label: translate({id: 'quiz.goal.quadruped.label', message: '四足控制闭环'}),
      hint: translate({id: 'quiz.goal.quadruped.hint', message: '步态、运动学与仿真'}),
    },
    vla: {
      label: translate({id: 'quiz.goal.vla.label', message: '机械臂与 VLA'}),
      hint: translate({id: 'quiz.goal.vla.hint', message: '动作分块与大模型'}),
    },
    humanoid: {
      label: translate({id: 'quiz.goal.humanoid.label', message: '双足人形运控'}),
      hint: translate({id: 'quiz.goal.humanoid.hint', message: 'PPO 行走与抗推平衡'}),
    },
    agentic: {
      label: translate({id: 'quiz.goal.agentic.label', message: 'RUA 与自主导航'}),
      hint: translate({id: 'quiz.goal.agentic.hint', message: '护栏、MCP 与拓扑规划'}),
    },
    sim2real: {
      label: translate({id: 'quiz.goal.sim2real.label', message: 'Sim2Real 真机'}),
      hint: translate({id: 'quiz.goal.sim2real.hint', message: '标定、延迟与安全验收'}),
    },
  };

  const routeCopy: Record<RouteId, RouteCopy> = {
    'zero-to-quadruped': {
      label: translate({id: 'quiz.route.quadruped.label', message: '零基础四足控制闭环'}),
      tagline: translate({
        id: 'quiz.route.quadruped.tagline',
        message: '免显卡先在浏览器里上手仿真，再按 CS123 八章跑通 PD、正逆运动学与步态闭环。',
      }),
      steps: [
        {
          title: translate({id: 'quiz.route.quadruped.s1Title', message: '3 分钟玩在线仿真'}),
          outcome: translate({
            id: 'quiz.route.quadruped.s1Desc',
            message: '免安装操控 G1 / Go2 / 小黄鸭并体验外力推撞恢复',
          }),
          meta: translate({id: 'path.meta.browser', message: '零配置 · 浏览器'}),
        },
        {
          title: translate({id: 'quiz.route.quadruped.s2Title', message: '速览具身导论'}),
          outcome: translate({
            id: 'quiz.route.quadruped.s2Desc',
            message: '用 20 分钟看清核心任务、本体载体与全栈脉络',
          }),
          meta: translate({id: 'path.meta.read', message: '浏览器 · 图文导读'}),
        },
        {
          title: translate({id: 'quiz.route.quadruped.s3Title', message: '从 0 搭第一台四足'}),
          outcome: translate({
            id: 'quiz.route.quadruped.s3Desc',
            message: '配合交互式 PD / FK / IK 跑通完整控制闭环',
          }),
          meta: translate({id: 'path.meta.cpu', message: '纯 CPU · 本地可跑'}),
        },
      ],
    },
    'vla-manipulation': {
      label: translate({id: 'quiz.route.vla.label', message: 'VLA 24 章与机械臂操作'}),
      tagline: translate({
        id: 'quiz.route.vla.tagline',
        message: '从 24 章 + 导读系统主线切入，贯穿三频异步部署、量化与快速流加速及 ALOHA 双臂 ACT 闭环训练。',
      }),
      steps: [
        {
          title: translate({id: 'quiz.route.vla.s1Title', message: 'VLA 24 章 + 导读主线'}),
          outcome: translate({
            id: 'quiz.route.vla.s1Desc',
            message: '覆盖 RT-1 / ACT / π₀.₅–π₀.₇、视触觉、RL 后训练、3D 记忆、自适应分块与推理加速 / 快速流策略',
          }),
          meta: translate({id: 'quiz.meta.vla22', message: '纯 CPU · 24 章 + 导读'}),
        },
        {
          title: translate({id: 'quiz.route.vla.s2Title', message: '端侧三频部署与 RTC'}),
          outcome: translate({
            id: 'quiz.route.vla.s2Desc',
            message: '在交互时间轴中拆解 1 Hz / 50 Hz / 500 Hz 异步解耦与降级状态机',
          }),
          meta: translate({id: 'quiz.meta.triRate', message: '浏览器 · 交互实验室'}),
        },
        {
          title: translate({id: 'quiz.route.vla.s3Title', message: 'ACT 双臂操作训练实战'}),
          outcome: translate({
            id: 'quiz.route.vla.s3Desc',
            message: '基于 ALOHA 示教数据训练动作分块策略并完成 20 回合仿真评测',
          }),
          meta: translate({id: 'path.meta.gpu', message: '进阶 · 单卡 GPU'}),
        },
      ],
    },
    'humanoid-locomotion': {
      label: translate({id: 'quiz.route.humanoid.label', message: '双足人形强化学习运控'}),
      tagline: translate({
        id: 'quiz.route.humanoid.tagline',
        message: '先建立倒立摆捕获点物理直觉，再进阶 G1 万轮 PPO、Sim2Sim 与 MicroDuck 课程训练。',
      }),
      steps: [
        {
          title: translate({id: 'quiz.route.humanoid.s1Title', message: 'LIPM 抗推平衡实验室'}),
          outcome: translate({
            id: 'quiz.route.humanoid.s1Desc',
            message: '拖动推力冲量观察 DCM 捕获点、CMP 髋策略与延迟失稳边界',
          }),
          meta: translate({id: 'quiz.meta.lipm', message: '浏览器 + 纯 CPU'}),
        },
        {
          title: translate({id: 'quiz.route.humanoid.s2Title', message: '复现 Unitree G1 人形运控'}),
          outcome: translate({
            id: 'quiz.route.humanoid.s2Desc',
            message: '拆解 16 项奖励、万轮 PPO、Sim2Sim 与浏览器 LSTM 推理',
          }),
          meta: translate({id: 'path.meta.gpu', message: '进阶 · 单卡 GPU'}),
        },
        {
          title: translate({id: 'quiz.route.humanoid.s3Title', message: 'MicroDuck 双足强化学习'}),
          outcome: translate({
            id: 'quiz.route.humanoid.s3Desc',
            message: '结合奖励设计互动实验与 12 步课程学会跳墙与起身',
          }),
          meta: translate({id: 'quiz.meta.warpGpu', message: '单卡 GPU · PPO'}),
        },
      ],
    },
    'rua-agentic-nav': {
      label: translate({id: 'quiz.route.rua.label', message: 'RUA 智能体与自主导航'}),
      tagline: translate({
        id: 'quiz.route.rua.tagline',
        message: '无需 GPU 即可贯通 0–9 章（共 10 篇）理论与零依赖 MCP 安全护栏、异步时延、共形求助及 VLN 拓扑规划沙盒。',
      }),
      steps: [
        {
          title: translate({id: 'quiz.route.rua.s1Title', message: 'RUA 智能体理论（0–9 章）'}),
          outcome: translate({
            id: 'quiz.route.rua.s1Desc',
            message: '全 10 篇覆盖运行时安全围栏、ROS 2 MCP、多机协同、约束规划、实时 Harness、CBF 防护与失败归因 / 共形校准',
          }),
          meta: translate({id: 'quiz.meta.rua9', message: '纯 CPU · 0–9 章（10 篇）'}),
        },
        {
          title: translate({id: 'quiz.route.rua.s2Title', message: 'RUA 机械臂 MCP 沙盒'}),
          outcome: translate({
            id: 'quiz.route.rua.s2Desc',
            message: '25 项纯 Python 确定性单测、制动限速与 UNKNOWN_STATE 隔离演练',
          }),
          meta: translate({id: 'quiz.meta.mcpLab', message: '浏览器 + 纯 CPU'}),
        },
        {
          title: translate({id: 'quiz.route.rua.s3Title', message: 'VLN 拓扑规划防死循环沙盒'}),
          outcome: translate({
            id: 'quiz.route.rua.s3Desc',
            message: '实时封路验证 Dijkstra 绕行、访问惩罚打分与诚实停机判据',
          }),
          meta: translate({id: 'quiz.meta.vlnLab', message: '浏览器 + 纯 CPU'}),
        },
      ],
    },
    'hardware-sim2real': {
      label: translate({id: 'quiz.route.hw.label', message: '硬件控制与 Sim2Real 真机'}),
      tagline: translate({
        id: 'quiz.route.hw.tagline',
        message: '把经典控制直觉映射到强化学习策略，按分级急停清单推进四足与 SO-101 机械臂上机。',
      }),
      steps: [
        {
          title: translate({id: 'quiz.route.hw.s1Title', message: '把控制直觉接到 RL'}),
          outcome: translate({
            id: 'quiz.route.hw.s1Desc',
            message: '打通奖励函数、策略网络与并行仿真的概念桥梁',
          }),
          meta: translate({id: 'path.meta.rl', message: '纯 CPU · RL 入门'}),
        },
        {
          title: translate({id: 'quiz.route.hw.s2Title', message: '四足 Sim2Real 部署指南'}),
          outcome: translate({
            id: 'quiz.route.hw.s2Desc',
            message: '核查关节顺序、极性零位、通信延迟与 L0–L3 分级急停验收',
          }),
          meta: translate({id: 'path.meta.sim2real', message: '真机 · 上机清单'}),
        },
        {
          title: translate({id: 'quiz.route.hw.s3Title', message: 'SO-101 + LeRobot 真机'}),
          outcome: translate({
            id: 'quiz.route.hw.s3Desc',
            message: '完成机械臂连通、串口检查、遥操作数采与动作回放',
          }),
          meta: translate({id: 'path.meta.real', message: '真机 · 低成本套件'}),
        },
      ],
    },
    'amd-rocm-cloud': {
      label: translate({id: 'quiz.route.amd.label', message: 'AMD ROCm 与云端算力'}),
      tagline: translate({
        id: 'quiz.route.amd.tagline',
        message: '从免装云端 JupyterHub 出发，在 AMD Radeon / ROCm 生态跑通 Go2 MJX 与 MicroDuck 训练。',
      }),
      steps: [
        {
          title: translate({id: 'quiz.route.amd.s1Title', message: '打开 AUP 云算力环境'}),
          outcome: translate({
            id: 'quiz.route.amd.s1Desc',
            message: '浏览器直连 JupyterHub 与预配 ROCm 计算环境',
          }),
          meta: translate({id: 'path.meta.cloud', message: '浏览器 · 云端免装'}),
        },
        {
          title: translate({id: 'quiz.route.amd.s2Title', message: 'Go2 四足 MJX（ROCm 10.2）'}),
          outcome: translate({
            id: 'quiz.route.amd.s2Desc',
            message: '8 GB 显存可训，R9700 约 4.5h 满训并直通官方 Sim2Sim 栈',
          }),
          meta: translate({id: 'path.meta.rocm', message: '单卡 GPU · ROCm / CUDA'}),
        },
        {
          title: translate({id: 'quiz.route.amd.s3Title', message: 'MicroDuck RL · AMD ROCm'}),
          outcome: translate({
            id: 'quiz.route.amd.s3Desc',
            message: '在 R9700 编译 MuJoCo Warp，修复动态接触并训练双足 PPO',
          }),
          meta: translate({id: 'path.meta.rocm2', message: '单卡 GPU · Radeon'}),
        },
      ],
    },
  };

  const updateAnswer = <K extends keyof QuizAnswers>(key: K, value: QuizAnswers[K]) => {
    const nextAnswers: QuizAnswers = {...answers, [key]: value};
    const nextTop = scoreRoutes(nextAnswers)[0];
    setAnswers(nextAnswers);
    setRestored(false);
    saveQuizState(nextAnswers, nextTop.profile.id);
  };

  const handleReset = () => {
    clearQuizState();
    setAnswers(DEFAULT_QUIZ_ANSWERS);
    setRestored(false);
  };

  const topCopy = routeCopy[top.profile.id];
  const TopIcon = routeIcons[top.profile.id];
  const firstStepHref = top.profile.steps[0].to;

  return (
    <section className={styles.features} aria-labelledby="learning-title">
      <div className="home-container">
        <div className={styles.header}>
          <p className="section-kicker">{translate({id: 'quiz.kicker', message: '30 秒具身路线匹配器'})}</p>
          <h2 id="learning-title">
            {translate({id: 'quiz.heading', message: '30 秒测测你的具身路线。'})}
          </h2>
          <p className={styles.subtitle}>
            {translate({
              id: 'quiz.subtitle',
              message: '勾选背景、设备与目标机器人，实时按本地规则匹配 3 步学习主线与备选方案；支持键盘方向键切换。',
            })}
          </p>
        </div>

        <div className={styles.quizShell}>
          <div className={styles.quizControls}>
            <RadioGroupRow
              groupId="quiz-q-background"
              stepTag="Q1"
              question={translate({id: 'quiz.q.background', message: '你目前的背景方向？'})}
              options={BACKGROUND_OPTIONS}
              value={answers.background}
              getOptionId={id => `quiz-opt-bg-${id}`}
              getIcon={id => bgIcons[id]}
              getLabel={id => bgCopy[id].label}
              getHint={id => bgCopy[id].hint}
              onSelect={id => updateAnswer('background', id)}
            />
            <RadioGroupRow
              groupId="quiz-q-hardware"
              stepTag="Q2"
              question={translate({id: 'quiz.q.hardware', message: '手头可用的硬件条件？'})}
              options={HARDWARE_OPTIONS}
              value={answers.hardware}
              getOptionId={id => `quiz-opt-hw-${id}`}
              getIcon={id => hwIcons[id]}
              getLabel={id => hwCopy[id].label}
              getHint={id => hwCopy[id].hint}
              onSelect={id => updateAnswer('hardware', id)}
            />
            <RadioGroupRow
              groupId="quiz-q-goal"
              stepTag="Q3"
              question={translate({id: 'quiz.q.goal', message: '最想亲手做出的机器人？'})}
              options={GOAL_OPTIONS}
              value={answers.goal}
              getOptionId={id => `quiz-opt-goal-${id}`}
              getIcon={id => goalIcons[id]}
              getLabel={id => goalCopy[id].label}
              getHint={id => goalCopy[id].hint}
              onSelect={id => updateAnswer('goal', id)}
            />
          </div>

          <div
            id="quiz-result-panel"
            className={`${styles.resultCard} ${styles[`accent_${top.profile.accent}`]}`}
          >
            <p className={styles.srOnly} role="status" aria-live="polite" aria-atomic="true">
              {translate(
                {
                  id: 'quiz.result.liveAnnounce',
                  message: '已匹配推荐路线：{route}，规则匹配度 {score}%',
                },
                {route: topCopy.label, score: String(top.score)},
              )}
            </p>

            <div className={styles.resultTop}>
              <div className={styles.resultIdentity}>
                <span className={styles.resultIcon}>
                  <TopIcon size={20} strokeWidth={2} aria-hidden="true" />
                </span>
                <span className={styles.resultKicker}>
                  {translate({id: 'quiz.result.kicker', message: '推荐主线'})}
                </span>
              </div>
              <div className={styles.resultPills}>
                {restored && (
                  <span className={styles.restoredPill}>
                    <History size={12} strokeWidth={2.2} aria-hidden="true" />
                    <span>{translate({id: 'quiz.result.restored', message: '已恢复上次推荐'})}</span>
                  </span>
                )}
                <span className={styles.matchPill}>
                  {translate(
                    {id: 'quiz.result.matchBadge', message: '规则匹配度 {score}%'},
                    {score: String(top.score)},
                  )}
                </span>
              </div>
            </div>

            <h3 id="quiz-result-title" className={styles.resultTitle}>
              {topCopy.label}
            </h3>
            <p className={styles.resultTagline}>{topCopy.tagline}</p>

            <div className={styles.progressWrap}>
              <div className={styles.progressMeta}>
                <span id="quiz-match-label">
                  {translate({id: 'quiz.result.ruleLabel', message: '本地规则评分（满分 100）'})}
                </span>
                <strong>{top.score}%</strong>
              </div>
              <div
                className={styles.progressTrack}
                role="progressbar"
                aria-labelledby="quiz-match-label"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={top.score}
              >
                <div className={styles.progressFill} style={{width: `${top.score}%`}} />
              </div>
              <p className={styles.ruleNote}>
                {translate({
                  id: 'quiz.result.ruleNote',
                  message: '基于 3 项输入的确定性权重打分，结果仅保存在当前浏览器（无痕模式下自动降级）。',
                })}
              </p>
            </div>

            <ol className={styles.stepList}>
              {top.profile.steps.map((stepMeta, idx) => {
                const copy = topCopy.steps[idx];
                const TierIcon = tierIcons[stepMeta.tone];
                return (
                  <li key={stepMeta.to}>
                    <Link to={stepMeta.to} className={styles.stepItem}>
                      <span className={styles.stepNum}>{stepMeta.step}</span>
                      <div className={styles.stepContent}>
                        <div className={styles.stepHead}>
                          <strong>{copy.title}</strong>
                          <span className={`${styles.badge} ${styles[`badge_${stepMeta.tone}`]}`}>
                            <TierIcon size={12} strokeWidth={2.2} aria-hidden="true" />
                            <span>{copy.meta}</span>
                          </span>
                        </div>
                        <p>{copy.outcome}</p>
                      </div>
                      <ArrowUpRight className={styles.stepArrow} size={17} aria-hidden="true" />
                    </Link>
                  </li>
                );
              })}
            </ol>

            <div className={styles.resultActions}>
              <Link className={styles.primaryCta} to={firstStepHref}>
                <span>{translate({id: 'quiz.result.startCta', message: '一键从起点开始'})}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <button type="button" className={styles.resetBtn} onClick={handleReset}>
                <RotateCcw size={14} strokeWidth={2.2} aria-hidden="true" />
                <span>{translate({id: 'quiz.result.resetBtn', message: '重置测验'})}</span>
              </button>
            </div>

            <div className={styles.altSection}>
              <p className={styles.altHeading}>
                {translate({id: 'quiz.result.altTitle', message: '也可以看看备选路线'})}
              </p>
              <div className={styles.altGrid}>
                {alternatives.map(item => {
                  const AltIcon = routeIcons[item.profile.id];
                  const altCopy = routeCopy[item.profile.id];
                  return (
                    <Link
                      key={item.profile.id}
                      to={item.profile.steps[0].to}
                      className={styles.altCard}
                    >
                      <AltIcon size={15} strokeWidth={2} aria-hidden="true" />
                      <span className={styles.altLabel}>{altCopy.label}</span>
                      <span className={styles.altScore}>{item.score}%</span>
                      <ArrowUpRight size={14} aria-hidden="true" />
                    </Link>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
