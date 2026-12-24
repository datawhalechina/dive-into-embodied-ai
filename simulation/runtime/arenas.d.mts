export type ArenaId = 'open' | 'checkpoints' | 'slalom' | 'terrain';

export interface ArenaGeom {
  name: string;
  type: 'box' | 'cylinder';
  pos: [number, number, number];
  size: number[];
  rgba: string;
}

export interface ArenaTarget {
  id: string;
  kind: 'gate' | 'finish' | 'crystal';
  pos: [number, number, number];
  radius: number;
  points: number;
}

export interface ArenaSpec {
  id: ArenaId;
  modelId: string;
  ordered: boolean;
  unit: number;
  propH: number;
  parSec: number;
  geoms: ArenaGeom[];
  targets: ArenaTarget[];
}

export interface ArenaProfile {
  fwd: [number, number];
  left: [number, number];
  unit: number;
  radius: number;
  propH: number;
  stepH: number;
  stepD: number;
  stepW: number;
  parSec: Record<string, number>;
}

export const ARENA_IDS: ArenaId[];
export function arenaProfile(modelId: string): ArenaProfile;
export function buildArena(modelId: string, arenaId?: ArenaId): ArenaSpec;
export function injectArenaXml(xml: string, modelId: string, arenaId?: ArenaId): string;
