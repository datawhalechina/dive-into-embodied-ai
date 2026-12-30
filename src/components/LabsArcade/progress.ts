import {VALID_LAB_IDS, type LabId, type LabMeta} from './data';
import {
  LABS_PROGRESS_EVENT,
  LABS_PROGRESS_STORAGE_KEY,
  emitProgressEvent,
} from '../../utils/learningProgress';

export const PROGRESS_STORAGE_KEY = LABS_PROGRESS_STORAGE_KEY;

export type BadgeId =
  | 'first-spark'
  | 'safety-keeper'
  | 'brain-tamer'
  | 'balance-master'
  | 'pathfinder'
  | 'arcade-clear';

export interface BadgeStatus {
  id: BadgeId;
  current: number;
  target: number;
  unlocked: boolean;
  accent: string;
}

interface StoredProgressV1 {
  version: 1;
  exploredIds: string[];
}

function sanitizeIds(raw: unknown): LabId[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<LabId>();
  const valid: LabId[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && VALID_LAB_IDS.has(item as LabId)) {
      const id = item as LabId;
      if (!seen.has(id)) {
        seen.add(id);
        valid.push(id);
      }
    }
  }
  return valid;
}

export function loadExploredIds(): LabId[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<StoredProgressV1> | null;
    if (!parsed || parsed.version !== 1) return [];
    return sanitizeIds(parsed.exploredIds);
  } catch {
    return [];
  }
}

export function saveExploredIds(ids: readonly LabId[]): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const payload: StoredProgressV1 = {
      version: 1,
      exploredIds: sanitizeIds(ids),
    };
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(payload));
    emitProgressEvent(LABS_PROGRESS_EVENT);
    return true;
  } catch {
    return false;
  }
}

export function markExplored(ids: readonly LabId[], labId: LabId): LabId[] {
  if (ids.includes(labId)) return [...ids];
  return [...ids, labId];
}

export function toggleExplored(ids: readonly LabId[], labId: LabId): LabId[] {
  if (ids.includes(labId)) {
    return ids.filter((id) => id !== labId);
  }
  return [...ids, labId];
}

export function resetStoredProgress(): LabId[] {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(PROGRESS_STORAGE_KEY);
    } catch {
      // Ignore storage failures in restricted browsing modes.
    }
    emitProgressEvent(LABS_PROGRESS_EVENT);
  }
  return [];
}

function countByCategory(explored: ReadonlySet<LabId>, labs: readonly LabMeta[], category: LabMeta['category']) {
  let current = 0;
  let target = 0;
  for (const lab of labs) {
    if (lab.category === category) {
      target += 1;
      if (explored.has(lab.id)) current += 1;
    }
  }
  return {current, target};
}

export function computeBadges(exploredIds: readonly LabId[], labs: readonly LabMeta[]): BadgeStatus[] {
  const explored = new Set(exploredIds);
  const safety = countByCategory(explored, labs, 'safety');
  const vla = countByCategory(explored, labs, 'vla');
  const physics = countByCategory(explored, labs, 'physics');
  const navigation = countByCategory(explored, labs, 'navigation');
  const total = labs.length;
  const doneCount = labs.reduce((acc, lab) => acc + (explored.has(lab.id) ? 1 : 0), 0);

  return [
    {
      id: 'first-spark',
      current: Math.min(doneCount, 1),
      target: 1,
      unlocked: doneCount >= 1,
      accent: '#b45309',
    },
    {
      id: 'safety-keeper',
      current: safety.current,
      target: safety.target,
      unlocked: safety.target > 0 && safety.current === safety.target,
      accent: '#c2410c',
    },
    {
      id: 'brain-tamer',
      current: vla.current,
      target: vla.target,
      unlocked: vla.target > 0 && vla.current === vla.target,
      accent: '#6d28d9',
    },
    {
      id: 'balance-master',
      current: physics.current,
      target: physics.target,
      unlocked: physics.target > 0 && physics.current === physics.target,
      accent: '#0066cc',
    },
    {
      id: 'pathfinder',
      current: navigation.current,
      target: navigation.target,
      unlocked: navigation.target > 0 && navigation.current === navigation.target,
      accent: '#0f766e',
    },
    {
      id: 'arcade-clear',
      current: doneCount,
      target: total,
      unlocked: total > 0 && doneCount === total,
      accent: '#047857',
    },
  ];
}
