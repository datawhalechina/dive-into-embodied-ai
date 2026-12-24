export type RobotCategory = 'quadruped' | 'biped';

export interface RobotMeta {
  id: string;
  category: RobotCategory;
  height: string;
  specBadge: string;
  accent: string;
  stats: {
    speed: number;   // 0..100
    scale: number;   // 0..100
    agility: number; // 0..100
  };
}

export const ROBOT_META: Record<string, RobotMeta> = {
  go2: {
    id: 'go2',
    category: 'quadruped',
    height: '0.40 m',
    specBadge: '12-DoF',
    accent: '#0284c7',
    stats: {speed: 94, scale: 42, agility: 80},
  },
  g1: {
    id: 'g1',
    category: 'biped',
    height: '1.30 m',
    specBadge: '12-DoF LSTM',
    accent: '#2563eb',
    stats: {speed: 78, scale: 76, agility: 84},
  },
  h1: {
    id: 'h1',
    category: 'biped',
    height: '1.80 m',
    specBadge: '10-DoF LSTM',
    accent: '#475569',
    stats: {speed: 80, scale: 100, agility: 76},
  },
  'h1-2': {
    id: 'h1-2',
    category: 'biped',
    height: '1.80 m',
    specBadge: '12-DoF LSTM',
    accent: '#0f766e',
    stats: {speed: 82, scale: 100, agility: 88},
  },
  'pupper-v3': {
    id: 'pupper-v3',
    category: 'quadruped',
    height: '0.25 m',
    specBadge: '12-DoF PPO',
    accent: '#6366f1',
    stats: {speed: 68, scale: 28, agility: 74},
  },
  microduck: {
    id: 'microduck',
    category: 'biped',
    height: '0.35 m',
    specBadge: '14-DoF PPO',
    accent: '#d97706',
    stats: {speed: 48, scale: 34, agility: 86},
  },
  quaddle: {
    id: 'quaddle',
    category: 'quadruped',
    height: '0.15 m',
    specBadge: '46 Skills',
    accent: '#ea580c',
    stats: {speed: 40, scale: 18, agility: 100},
  },
};
