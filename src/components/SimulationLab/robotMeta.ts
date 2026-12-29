export type RobotCategory = 'quadruped' | 'biped';

export type RobotGroupId =
  | 'desktop-quaddle'
  | 'rl-quadruped'
  | 'humanoid-biped'
  | 'micro-biped';

export type RobotSpecKey =
  | 'specGo2'
  | 'specG1'
  | 'specH1'
  | 'specH12'
  | 'specPupper'
  | 'specMicroduck'
  | 'specQuaddle';

export type RobotLocaleNoteKey = 'localeZhOnly' | 'localeEnReady' | 'localeTri';

export interface RobotMeta {
  id: string;
  category: RobotCategory;
  groupId: RobotGroupId;
  height: string;
  specKey: RobotSpecKey;
  localeNote: RobotLocaleNoteKey;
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
    groupId: 'rl-quadruped',
    height: '0.40 m',
    specKey: 'specGo2',
    localeNote: 'localeZhOnly',
    accent: '#0284c7',
    stats: {speed: 94, scale: 42, agility: 80},
  },
  g1: {
    id: 'g1',
    category: 'biped',
    groupId: 'humanoid-biped',
    height: '1.30 m',
    specKey: 'specG1',
    localeNote: 'localeZhOnly',
    accent: '#2563eb',
    stats: {speed: 78, scale: 76, agility: 84},
  },
  h1: {
    id: 'h1',
    category: 'biped',
    groupId: 'humanoid-biped',
    height: '1.80 m',
    specKey: 'specH1',
    localeNote: 'localeZhOnly',
    accent: '#475569',
    stats: {speed: 80, scale: 100, agility: 76},
  },
  'h1-2': {
    id: 'h1-2',
    category: 'biped',
    groupId: 'humanoid-biped',
    height: '1.80 m',
    specKey: 'specH12',
    localeNote: 'localeZhOnly',
    accent: '#0f766e',
    stats: {speed: 82, scale: 100, agility: 88},
  },
  'pupper-v3': {
    id: 'pupper-v3',
    category: 'quadruped',
    groupId: 'rl-quadruped',
    height: '0.25 m',
    specKey: 'specPupper',
    localeNote: 'localeZhOnly',
    accent: '#6366f1',
    stats: {speed: 68, scale: 28, agility: 74},
  },
  microduck: {
    id: 'microduck',
    category: 'biped',
    groupId: 'micro-biped',
    height: '0.35 m',
    specKey: 'specMicroduck',
    localeNote: 'localeZhOnly',
    accent: '#d97706',
    stats: {speed: 48, scale: 34, agility: 86},
  },
  quaddle: {
    id: 'quaddle',
    category: 'quadruped',
    groupId: 'desktop-quaddle',
    height: '0.15 m',
    specKey: 'specQuaddle',
    localeNote: 'localeEnReady',
    accent: '#ea580c',
    stats: {speed: 40, scale: 18, agility: 100},
  },
};
