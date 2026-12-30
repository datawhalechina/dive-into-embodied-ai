export const LEARNED_CHAPTERS_STORAGE_KEY = 'embodied-ai.learned-chapters.v1';
export const LABS_PROGRESS_STORAGE_KEY = 'embodied-ai.labs-progress.v1';

export const LEARNED_CHAPTERS_EVENT = 'embodied-ai:learned-chapters-change';
export const LABS_PROGRESS_EVENT = 'embodied-ai:labs-progress-change';

export type ReaderBadgeId =
  | 'chapter-starter'
  | 'chapter-scholar'
  | 'chapter-trailblazer';

export interface ReaderBadgeStatus {
  id: ReaderBadgeId;
  current: number;
  target: number;
  unlocked: boolean;
  accent: string;
}

interface StoredLearnedChaptersV1 {
  version: 1;
  chapterIds: string[];
}

export const READER_BADGE_MILESTONES: ReadonlyArray<{
  id: ReaderBadgeId;
  target: number;
  accent: string;
}> = [
  {id: 'chapter-starter', target: 1, accent: '#0e7490'},
  {id: 'chapter-scholar', target: 5, accent: '#0057c2'},
  {id: 'chapter-trailblazer', target: 15, accent: '#92400e'},
];

export function sanitizeChapterIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const id = item.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    clean.push(id);
  }
  return clean;
}

export function stringArraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function emitProgressEvent(eventName: string): void {
  if (typeof window === 'undefined' || typeof CustomEvent === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(eventName));
  } catch {
    // Ignore event dispatch failures in restricted environments.
  }
}

export function loadLearnedChapterIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LEARNED_CHAPTERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<StoredLearnedChaptersV1> | null;
    if (!parsed || parsed.version !== 1) return [];
    return sanitizeChapterIds(parsed.chapterIds);
  } catch {
    return [];
  }
}

export function saveLearnedChapterIds(ids: readonly string[]): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const payload: StoredLearnedChaptersV1 = {
      version: 1,
      chapterIds: sanitizeChapterIds(ids),
    };
    window.localStorage.setItem(LEARNED_CHAPTERS_STORAGE_KEY, JSON.stringify(payload));
    emitProgressEvent(LEARNED_CHAPTERS_EVENT);
    return true;
  } catch {
    return false;
  }
}

export function markChapterLearned(ids: readonly string[], chapterId: string): string[] {
  const cleanId = chapterId.trim();
  const base = sanitizeChapterIds(ids);
  if (!cleanId || base.includes(cleanId)) return base;
  return [...base, cleanId];
}

export function toggleLearnedChapter(ids: readonly string[], chapterId: string): string[] {
  const cleanId = chapterId.trim();
  const base = sanitizeChapterIds(ids);
  if (!cleanId) return base;
  if (base.includes(cleanId)) {
    return base.filter((id) => id !== cleanId);
  }
  return [...base, cleanId];
}

export function resetLearnedChapterIds(): string[] {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(LEARNED_CHAPTERS_STORAGE_KEY);
    } catch {
      // Ignore storage failures in restricted browsing modes.
    }
    emitProgressEvent(LEARNED_CHAPTERS_EVENT);
  }
  return [];
}

export function computeReaderBadges(learnedCount: number): ReaderBadgeStatus[] {
  const safeCount =
    typeof learnedCount === 'number' && Number.isFinite(learnedCount)
      ? Math.max(0, Math.floor(learnedCount))
      : 0;

  return READER_BADGE_MILESTONES.map((milestone) => ({
    id: milestone.id,
    current: Math.min(safeCount, milestone.target),
    target: milestone.target,
    unlocked: safeCount >= milestone.target,
    accent: milestone.accent,
  }));
}

export function subscribeLearningProgress(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;

  const handleStorage = (event: StorageEvent) => {
    if (
      event.key === null ||
      event.key === LEARNED_CHAPTERS_STORAGE_KEY ||
      event.key === LABS_PROGRESS_STORAGE_KEY
    ) {
      onChange();
    }
  };

  window.addEventListener(LEARNED_CHAPTERS_EVENT, onChange);
  window.addEventListener(LABS_PROGRESS_EVENT, onChange);
  window.addEventListener('storage', handleStorage);

  return () => {
    window.removeEventListener(LEARNED_CHAPTERS_EVENT, onChange);
    window.removeEventListener(LABS_PROGRESS_EVENT, onChange);
    window.removeEventListener('storage', handleStorage);
  };
}
