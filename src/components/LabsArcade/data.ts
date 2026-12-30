export type LabCategoryId = 'safety' | 'vla' | 'physics' | 'navigation' | 'rl';

export type LabLocaleSupport = 'trilingual' | 'zh-ui';

export type LabDifficulty = 'beginner' | 'intermediate' | 'advanced';

export type LabId =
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
  | 'microduck-lesson';

export interface LabMeta {
  id: LabId;
  componentKey: string;
  category: LabCategoryId;
  localeSupport: LabLocaleSupport;
  difficulty: LabDifficulty;
  minutes: number;
  docHref: string;
  standaloneHref?: string;
  featured?: boolean;
  darkStage?: boolean;
  accent: string;
}

export interface CategoryMeta {
  id: LabCategoryId;
  accent: string;
}

export interface SimRobotSummary {
  id: string;
  name: string;
  height: string;
  spec: string;
  accent: string;
}

export const CATEGORY_ORDER: readonly CategoryMeta[] = [
  {id: 'safety', accent: '#c2410c'},
  {id: 'vla', accent: '#6d28d9'},
  {id: 'physics', accent: '#0066cc'},
  {id: 'navigation', accent: '#0f766e'},
  {id: 'rl', accent: '#b45309'},
];

export const QUADDLE_LESSON_HREF = '/docs/practices/quadruped/quaddle-mujoco#live-demo';
export const SIMULATION_ROUTE_HREF = '/simulation';

// Verified specs aligned with src/components/SimulationLab/robotMeta.ts.
export const SIM_ROBOT_SUMMARIES: readonly SimRobotSummary[] = [
  {id: 'quaddle', name: 'Quaddle', height: '0.15 m', spec: 'PMTG-PPO · 46', accent: '#ea580c'},
  {id: 'pupper-v3', name: 'Pupper v3', height: '0.25 m', spec: '12-DoF PPO', accent: '#6366f1'},
  {id: 'microduck', name: 'MicroDuck', height: '0.35 m', spec: '14-DoF PPO', accent: '#d97706'},
  {id: 'go2', name: 'Unitree Go2', height: '0.40 m', spec: '12-DoF PPO', accent: '#0284c7'},
  {id: 'g1', name: 'Unitree G1', height: '1.30 m', spec: '12-DoF LSTM', accent: '#2563eb'},
  {id: 'h1', name: 'Unitree H1', height: '1.80 m', spec: '10-DoF LSTM', accent: '#475569'},
  {id: 'h1-2', name: 'Unitree H1-2', height: '1.80 m', spec: '12-DoF LSTM', accent: '#0f766e'},
];

// Ordered for symmetric 12-column Bento rows:
// 1 (SimulationLab 12) + 4 (Safety 6×2×2) + 3 (VLA 4×3) + 6 (Physics 4×3×2) + 4 (Navigation 6×2×2) + 3 (RL 4×3) = 21.
export const LABS: readonly LabMeta[] = [
  {
    id: 'simulation-lab',
    componentKey: 'SimulationLab',
    category: 'physics',
    localeSupport: 'trilingual',
    difficulty: 'beginner',
    minutes: 10,
    docHref: '/docs/foundations/simulation/intro',
    standaloneHref: '/simulation',
    featured: true,
    accent: '#0066cc',
  },
  // Safety (4)
  {
    id: 'rua-safety',
    componentKey: 'RuaSafetyPlayground',
    category: 'safety',
    localeSupport: 'trilingual',
    difficulty: 'beginner',
    minutes: 5,
    docHref: '/docs/practices/robot-arm/rua-mcp-sandbox#interactive-playground',
    accent: '#c2410c',
  },
  {
    id: 'cbf-safety-filter',
    componentKey: 'CbfSafetyFilterPlayground',
    category: 'safety',
    localeSupport: 'trilingual',
    difficulty: 'intermediate',
    minutes: 6,
    docHref: '/docs/practices/robot-arm/cbf-safety-filter-sandbox#interactive-playground',
    accent: '#dc2626',
  },
  {
    id: 'safety-envelope',
    componentKey: 'SafetyEnvelopePlayground',
    category: 'safety',
    localeSupport: 'trilingual',
    difficulty: 'intermediate',
    minutes: 6,
    docHref: '/docs/practices/robot-arm/safety-envelope-sandbox#interactive-playground',
    accent: '#b45309',
  },
  {
    id: 'async-rua-latency',
    componentKey: 'AsyncRuaLatencyPlayground',
    category: 'safety',
    localeSupport: 'trilingual',
    difficulty: 'intermediate',
    minutes: 6,
    docHref: '/docs/practices/robot-arm/async-rua-latency-sandbox#interactive-playground',
    accent: '#ea580c',
  },
  // VLA (3)
  {
    id: 'action-chunking',
    componentKey: 'ActionChunkingPlayground',
    category: 'vla',
    localeSupport: 'trilingual',
    difficulty: 'intermediate',
    minutes: 5,
    docHref: '/docs/foundations/vla/rtc_realtime_execution#action-chunking-playground',
    accent: '#6d28d9',
  },
  {
    id: 'tri-rate-timeline',
    componentKey: 'TriRateTimelinePlayground',
    category: 'vla',
    localeSupport: 'trilingual',
    difficulty: 'advanced',
    minutes: 6,
    docHref: '/docs/foundations/vla/edge-deployment-and-tri-rate-architecture#interactive-timeline-playground',
    accent: '#4f46e5',
  },
  {
    id: 'rekep-constraint',
    componentKey: 'RekepConstraintPlayground',
    category: 'vla',
    localeSupport: 'trilingual',
    difficulty: 'advanced',
    minutes: 7,
    docHref: '/docs/practices/robot-arm/rekep-constraint-sandbox#interactive-playground',
    accent: '#7c3aed',
  },
  // Physics & Balance (remaining 6)
  {
    id: 'lipm-balance',
    componentKey: 'LipmBalancePlayground',
    category: 'physics',
    localeSupport: 'trilingual',
    difficulty: 'intermediate',
    minutes: 6,
    docHref: '/docs/practices/humanoid/balance-control/lipm-sandbox#interactive-playground',
    accent: '#0284c7',
  },
  {
    id: 'sysid-actuator',
    componentKey: 'SysidActuatorPlayground',
    category: 'physics',
    localeSupport: 'trilingual',
    difficulty: 'advanced',
    minutes: 7,
    docHref: '/docs/practices/quadruped/sim2real-guide/sysid-sandbox#interactive-playground',
    accent: '#0369a1',
  },
  {
    id: 'bimanual-impedance',
    componentKey: 'BimanualImpedancePlayground',
    category: 'physics',
    localeSupport: 'trilingual',
    difficulty: 'advanced',
    minutes: 7,
    docHref: '/docs/practices/robot-arm/bimanual-impedance-sandbox#interactive-playground',
    accent: '#2563eb',
  },
  {
    id: 'cs123-pd',
    componentKey: 'PdPlayground',
    category: 'physics',
    localeSupport: 'zh-ui',
    difficulty: 'beginner',
    minutes: 8,
    docHref: '/docs/practices/quadruped/cs123/pid-control',
    standaloneHref: '/cs123/pd-playground',
    darkStage: true,
    accent: '#0891b2',
  },
  {
    id: 'cs123-fk',
    componentKey: 'FkPlayground',
    category: 'physics',
    localeSupport: 'zh-ui',
    difficulty: 'beginner',
    minutes: 6,
    docHref: '/docs/practices/quadruped/cs123/forward-kinematics',
    standaloneHref: '/cs123/fk-playground',
    darkStage: true,
    accent: '#0d9488',
  },
  {
    id: 'cs123-ik',
    componentKey: 'IkPlayground',
    category: 'physics',
    localeSupport: 'zh-ui',
    difficulty: 'intermediate',
    minutes: 8,
    docHref: '/docs/practices/quadruped/cs123/inverse-kinematics',
    standaloneHref: '/cs123/ik-playground',
    darkStage: true,
    accent: '#1d4ed8',
  },
  // Navigation & Perception (4)
  {
    id: 'mpc-nav',
    componentKey: 'MpcNavPlayground',
    category: 'navigation',
    localeSupport: 'trilingual',
    difficulty: 'intermediate',
    minutes: 7,
    docHref: '/docs/practices/mobile-manipulation/navigation-basics/mpc-sandbox#interactive-playground',
    accent: '#0d9488',
  },
  {
    id: 'vln-topo',
    componentKey: 'VlnTopoPlayground',
    category: 'navigation',
    localeSupport: 'trilingual',
    difficulty: 'intermediate',
    minutes: 6,
    docHref: '/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox#interactive-playground',
    accent: '#0f766e',
  },
  {
    id: 'whole-body-ik',
    componentKey: 'WholeBodyIkPlayground',
    category: 'navigation',
    localeSupport: 'trilingual',
    difficulty: 'intermediate',
    minutes: 7,
    docHref: '/docs/practices/mobile-manipulation/mobile-manip-demo/whole-body-ik-sandbox#interactive-playground',
    accent: '#0891b2',
  },
  {
    id: 'sensor-calibration',
    componentKey: 'SensorCalibrationPlayground',
    category: 'navigation',
    localeSupport: 'zh-ui',
    difficulty: 'intermediate',
    minutes: 6,
    docHref: '/docs/foundations/perception/sensor-calibration-sim2real',
    standaloneHref: '/perception/sensor-calibration-playground',
    darkStage: true,
    accent: '#059669',
  },
  // Reinforcement Learning (3)
  {
    id: 'dqn-viz',
    componentKey: 'DqnViz',
    category: 'rl',
    localeSupport: 'trilingual',
    difficulty: 'beginner',
    minutes: 5,
    docHref: '/docs/foundations/rl-for-robotics/dqn',
    darkStage: true,
    accent: '#b45309',
  },
  {
    id: 'cartpole-pyodide',
    componentKey: 'CartPolePyodide',
    category: 'rl',
    localeSupport: 'trilingual',
    difficulty: 'beginner',
    minutes: 5,
    docHref: '/docs/foundations/simulation/gymnasium',
    darkStage: true,
    accent: '#a16207',
  },
  {
    id: 'microduck-lesson',
    componentKey: 'MicroDuckLesson',
    category: 'rl',
    localeSupport: 'trilingual',
    difficulty: 'beginner',
    minutes: 8,
    docHref: '/docs/practices/humanoid/microduck-rl',
    accent: '#d97706',
  },
];

export const VALID_LAB_IDS: ReadonlySet<LabId> = new Set(LABS.map((lab) => lab.id));
