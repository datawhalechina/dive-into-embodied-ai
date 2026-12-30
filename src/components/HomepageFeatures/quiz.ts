export const QUIZ_STORAGE_KEY = 'embodied-ai.path-quiz.v1';
export const QUIZ_SCHEMA_VERSION = 1 as const;

export type HardwareTier = 'browser' | 'cpu' | 'gpu' | 'real';
export type BackgroundId = 'beginner' | 'algo' | 'control' | 'software';
export type HardwareId = 'browser' | 'cpu' | 'nvidia' | 'amd' | 'robot';
export type GoalId = 'quadruped' | 'vla' | 'humanoid' | 'agentic' | 'sim2real';

export type RouteId =
  | 'zero-to-quadruped'
  | 'vla-manipulation'
  | 'humanoid-locomotion'
  | 'rua-agentic-nav'
  | 'hardware-sim2real'
  | 'amd-rocm-cloud';

export type RouteAccent = 'blue' | 'violet' | 'green' | 'amber' | 'teal' | 'cyan';

export interface QuizAnswers {
  background: BackgroundId;
  hardware: HardwareId;
  goal: GoalId;
}

export interface QuizStepMeta {
  step: '01' | '02' | '03';
  tone: HardwareTier;
  to: string;
}

export interface RouteProfile {
  id: RouteId;
  accent: RouteAccent;
  steps: readonly [QuizStepMeta, QuizStepMeta, QuizStepMeta];
}

export interface ScoredRoute {
  profile: RouteProfile;
  score: number;
}

export interface StoredQuizStateV1 {
  version: typeof QUIZ_SCHEMA_VERSION;
  answers: QuizAnswers;
  topRouteId: RouteId;
}

export const BACKGROUND_OPTIONS: readonly BackgroundId[] = [
  'beginner',
  'algo',
  'control',
  'software',
];

export const HARDWARE_OPTIONS: readonly HardwareId[] = [
  'browser',
  'cpu',
  'nvidia',
  'amd',
  'robot',
];

export const GOAL_OPTIONS: readonly GoalId[] = [
  'quadruped',
  'vla',
  'humanoid',
  'agentic',
  'sim2real',
];

export const DEFAULT_QUIZ_ANSWERS: QuizAnswers = {
  background: 'beginner',
  hardware: 'browser',
  goal: 'quadruped',
};

export const ROUTE_PROFILES: readonly RouteProfile[] = [
  {
    id: 'zero-to-quadruped',
    accent: 'green',
    steps: [
      {step: '01', tone: 'browser', to: '/simulation'},
      {step: '02', tone: 'browser', to: '/docs/introduction/intro'},
      {step: '03', tone: 'cpu', to: '/docs/practices/quadruped/cs123/intro'},
    ],
  },
  {
    id: 'vla-manipulation',
    accent: 'violet',
    steps: [
      {step: '01', tone: 'cpu', to: '/docs/foundations/vla/vla-intro'},
      {
        step: '02',
        tone: 'browser',
        to: '/docs/foundations/vla/edge-deployment-and-tri-rate-architecture',
      },
      {step: '03', tone: 'gpu', to: '/docs/practices/vla/act'},
    ],
  },
  {
    id: 'humanoid-locomotion',
    accent: 'blue',
    steps: [
      {
        step: '01',
        tone: 'browser',
        to: '/docs/practices/humanoid/balance-control/lipm-sandbox',
      },
      {step: '02', tone: 'gpu', to: '/docs/practices/humanoid/unitree-g1'},
      {step: '03', tone: 'gpu', to: '/docs/practices/humanoid/microduck-rl'},
    ],
  },
  {
    id: 'rua-agentic-nav',
    accent: 'teal',
    steps: [
      {step: '01', tone: 'cpu', to: '/docs/foundations/agentic-robotics/intro'},
      {
        step: '02',
        tone: 'browser',
        to: '/docs/practices/robot-arm/rua-mcp-sandbox',
      },
      {
        step: '03',
        tone: 'browser',
        to: '/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox',
      },
    ],
  },
  {
    id: 'hardware-sim2real',
    accent: 'amber',
    steps: [
      {step: '01', tone: 'cpu', to: '/docs/foundations/rl-for-robotics/intro'},
      {
        step: '02',
        tone: 'real',
        to: '/docs/practices/quadruped/sim2real-guide/placeholder',
      },
      {
        step: '03',
        tone: 'real',
        to: '/docs/practices/robot-arm/data-collection/so101-lerobot-real',
      },
    ],
  },
  {
    id: 'amd-rocm-cloud',
    accent: 'cyan',
    steps: [
      {step: '01', tone: 'browser', to: '/docs/practices/amd/aup-learning-cloud'},
      {step: '02', tone: 'gpu', to: '/docs/practices/amd/unitree-rl-mjx'},
      {step: '03', tone: 'gpu', to: '/docs/practices/amd/microduck-rl'},
    ],
  },
];

interface RouteWeights {
  background: Record<BackgroundId, number>;
  hardware: Record<HardwareId, number>;
  goal: Record<GoalId, number>;
}

// Deterministic rule-based scoring table. Every route's maximum possible sum equals 100.
const ROUTE_WEIGHTS: Record<RouteId, RouteWeights> = {
  'zero-to-quadruped': {
    background: {beginner: 30, algo: 10, control: 16, software: 18},
    hardware: {browser: 35, cpu: 28, nvidia: 14, amd: 14, robot: 12},
    goal: {quadruped: 35, vla: 8, humanoid: 14, agentic: 10, sim2real: 10},
  },
  'vla-manipulation': {
    background: {beginner: 8, algo: 30, control: 12, software: 20},
    hardware: {browser: 16, cpu: 20, nvidia: 35, amd: 22, robot: 22},
    goal: {quadruped: 6, vla: 35, humanoid: 10, agentic: 16, sim2real: 14},
  },
  'humanoid-locomotion': {
    background: {beginner: 10, algo: 30, control: 18, software: 14},
    hardware: {browser: 16, cpu: 14, nvidia: 35, amd: 24, robot: 14},
    goal: {quadruped: 16, vla: 8, humanoid: 35, agentic: 8, sim2real: 12},
  },
  'rua-agentic-nav': {
    background: {beginner: 18, algo: 20, control: 12, software: 30},
    hardware: {browser: 28, cpu: 35, nvidia: 20, amd: 14, robot: 16},
    goal: {quadruped: 8, vla: 18, humanoid: 8, agentic: 35, sim2real: 12},
  },
  'hardware-sim2real': {
    background: {beginner: 8, algo: 12, control: 30, software: 14},
    hardware: {browser: 8, cpu: 20, nvidia: 18, amd: 12, robot: 35},
    goal: {quadruped: 16, vla: 10, humanoid: 10, agentic: 10, sim2real: 35},
  },
  'amd-rocm-cloud': {
    background: {beginner: 16, algo: 25, control: 18, software: 20},
    hardware: {browser: 6, cpu: 6, nvidia: 4, amd: 45, robot: 6},
    goal: {quadruped: 30, vla: 14, humanoid: 26, agentic: 10, sim2real: 12},
  },
};

const VALID_BACKGROUNDS: ReadonlySet<string> = new Set(BACKGROUND_OPTIONS);
const VALID_HARDWARES: ReadonlySet<string> = new Set(HARDWARE_OPTIONS);
const VALID_GOALS: ReadonlySet<string> = new Set(GOAL_OPTIONS);
const VALID_ROUTE_IDS: ReadonlySet<string> = new Set(ROUTE_PROFILES.map(r => r.id));

export function isValidAnswers(raw: unknown): raw is QuizAnswers {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Record<string, unknown>;
  return (
    typeof candidate.background === 'string' &&
    VALID_BACKGROUNDS.has(candidate.background) &&
    typeof candidate.hardware === 'string' &&
    VALID_HARDWARES.has(candidate.hardware) &&
    typeof candidate.goal === 'string' &&
    VALID_GOALS.has(candidate.goal)
  );
}

export function scoreRoutes(answers: QuizAnswers): ScoredRoute[] {
  return ROUTE_PROFILES.map((profile, index) => {
    const weights = ROUTE_WEIGHTS[profile.id];
    const rawScore =
      weights.background[answers.background] +
      weights.hardware[answers.hardware] +
      weights.goal[answers.goal];
    const score = Math.max(0, Math.min(100, Math.round(rawScore)));
    return {profile, score, index};
  })
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.index - b.index))
    .map(({profile, score}) => ({profile, score}));
}

export function getTopRoute(answers: QuizAnswers): ScoredRoute {
  return scoreRoutes(answers)[0];
}

export function loadQuizState(): StoredQuizStateV1 | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(QUIZ_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredQuizStateV1> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.version !== QUIZ_SCHEMA_VERSION) return null;
    if (!isValidAnswers(parsed.answers)) return null;
    if (typeof parsed.topRouteId !== 'string' || !VALID_ROUTE_IDS.has(parsed.topRouteId)) {
      return null;
    }
    return {
      version: QUIZ_SCHEMA_VERSION,
      answers: {
        background: parsed.answers.background,
        hardware: parsed.answers.hardware,
        goal: parsed.answers.goal,
      },
      topRouteId: parsed.topRouteId as RouteId,
    };
  } catch {
    return null;
  }
}

export function saveQuizState(answers: QuizAnswers, topRouteId: RouteId): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const payload: StoredQuizStateV1 = {
      version: QUIZ_SCHEMA_VERSION,
      answers: {
        background: answers.background,
        hardware: answers.hardware,
        goal: answers.goal,
      },
      topRouteId,
    };
    window.localStorage.setItem(QUIZ_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function clearQuizState(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(QUIZ_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors in incognito or restricted browsers.
  }
}
