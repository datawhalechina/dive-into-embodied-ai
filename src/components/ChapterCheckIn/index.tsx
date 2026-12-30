import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import Link from '@docusaurus/Link';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import {useDoc} from '@docusaurus/plugin-content-docs/client';
import {translate} from '@docusaurus/Translate';
import clsx from 'clsx';
import {ArrowUpRight, Award, BookOpen, CheckCircle2, Circle, Sparkles} from 'lucide-react';
import {LABS, type LabId} from '@site/src/components/LabsArcade/data';
import {computeBadges, loadExploredIds} from '@site/src/components/LabsArcade/progress';
import {
  computeReaderBadges,
  loadLearnedChapterIds,
  saveLearnedChapterIds,
  stringArraysEqual,
  subscribeLearningProgress,
  toggleLearnedChapter,
  type ReaderBadgeId,
} from '@site/src/utils/learningProgress';
import styles from './styles.module.css';

function formatTemplate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));
}

function getReaderBadgeName(id: ReaderBadgeId): string {
  switch (id) {
    case 'chapter-starter':
      return translate({id: 'chapterCheckIn.badgeStarter', message: '初章启航'});
    case 'chapter-scholar':
      return translate({id: 'chapterCheckIn.badgeScholar', message: '研读达人'});
    case 'chapter-trailblazer':
      return translate({id: 'chapterCheckIn.badgeTrailblazer', message: '具身行者'});
  }
}

export default function ChapterCheckIn(): React.JSX.Element {
  const {i18n} = useDocusaurusContext();
  const {metadata} = useDoc();
  const chapterId = metadata.id;

  const [learnedIds, setLearnedIds] = useState<string[]>([]);
  const [exploredIds, setExploredIds] = useState<LabId[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [storageOk, setStorageOk] = useState(true);
  const [justCompleted, setJustCompleted] = useState(false);
  const pulseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const syncFromStorage = () => {
      const nextLearned = loadLearnedChapterIds();
      const nextExplored = loadExploredIds();
      setLearnedIds((prev) => (stringArraysEqual(prev, nextLearned) ? prev : nextLearned));
      setExploredIds((prev) => (stringArraysEqual(prev, nextExplored) ? prev : nextExplored));
      setHydrated(true);
    };

    syncFromStorage();
    return subscribeLearningProgress(syncFromStorage);
  }, []);

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current);
      }
    };
  }, []);

  const isLearned = hydrated && learnedIds.includes(chapterId);
  const learnedCount = hydrated ? learnedIds.length : 0;

  const labBadges = useMemo(
    () => computeBadges(hydrated ? exploredIds : [], LABS),
    [exploredIds, hydrated],
  );
  const unlockedLabBadges = useMemo(
    () => labBadges.filter((badge) => badge.unlocked).length,
    [labBadges],
  );

  const readerBadges = useMemo(() => computeReaderBadges(learnedCount), [learnedCount]);
  const unlockedReaderBadges = useMemo(
    () => readerBadges.filter((badge) => badge.unlocked).length,
    [readerBadges],
  );

  const nextMilestone = useMemo(
    () => readerBadges.find((badge) => !badge.unlocked) ?? null,
    [readerBadges],
  );

  const milestoneProgressPct = useMemo(() => {
    const maxTarget = readerBadges[readerBadges.length - 1]?.target ?? 15;
    if (maxTarget <= 0) return 0;
    return Math.min(100, Math.round((learnedCount / maxTarget) * 100));
  }, [learnedCount, readerBadges]);

  const handleToggle = useCallback(() => {
    const wasLearned = learnedIds.includes(chapterId);
    const next = toggleLearnedChapter(learnedIds, chapterId);
    setLearnedIds(next);
    setStorageOk(saveLearnedChapterIds(next));
    setHydrated(true);

    if (!wasLearned) {
      setJustCompleted(true);
      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current);
      }
      pulseTimerRef.current = window.setTimeout(() => {
        setJustCompleted(false);
        pulseTimerRef.current = null;
      }, 650);
    } else {
      setJustCompleted(false);
    }
  }, [chapterId, learnedIds]);

  const ratioTemplate = translate({id: 'chapterCheckIn.metricRatio', message: '{done} / {total}'});
  const chaptersValueTemplate = translate({
    id: 'chapterCheckIn.metricChaptersValue',
    message: '{count} 章',
  });
  const nextMilestoneTemplate = translate({
    id: 'chapterCheckIn.nextMilestone',
    message: '距下一里程碑「{badge}」还差 {remaining} 章',
  });

  const milestoneHint = nextMilestone
    ? formatTemplate(nextMilestoneTemplate, {
        badge: getReaderBadgeName(nextMilestone.id),
        remaining: Math.max(0, nextMilestone.target - learnedCount),
      })
    : translate({
        id: 'chapterCheckIn.allMilestonesDone',
        message: '全部 3 档阅读里程碑已点亮',
      });

  return (
    <aside
      className={clsx(styles.card, isLearned && styles.cardDone, justCompleted && styles.cardPulse)}
      aria-label={translate({id: 'chapterCheckIn.regionLabel', message: '章节学习打卡与徽章进度'})}
      data-markdown-exclude
      data-chapter-check-in="true"
      lang={i18n.currentLocale}
    >
      <div className={styles.topRow}>
        <div className={styles.intro}>
          <div className={styles.badgeLine}>
            <span className={styles.eyebrow}>
              <BookOpen size={14} aria-hidden="true" />
              <span>{translate({id: 'chapterCheckIn.eyebrow', message: '学习进度联动'})}</span>
            </span>
            <span className={clsx(styles.statusPill, isLearned && styles.statusPillDone)}>
              {isLearned
                ? translate({id: 'chapterCheckIn.statusDone', message: '本章已打卡'})
                : translate({id: 'chapterCheckIn.statusTodo', message: '本章待打卡'})}
            </span>
          </div>
          <p className={styles.milestoneHint}>
            <Sparkles size={14} className={styles.hintIcon} aria-hidden="true" />
            <span>{milestoneHint}</span>
          </p>
        </div>

        <button
          type="button"
          className={clsx(styles.checkButton, isLearned && styles.checkButtonDone)}
          aria-pressed={isLearned}
          onClick={handleToggle}
        >
          {isLearned ? (
            <CheckCircle2 size={18} aria-hidden="true" />
          ) : (
            <Circle size={18} aria-hidden="true" />
          )}
          <span>
            {isLearned
              ? translate({id: 'chapterCheckIn.actionDone', message: '已打卡学完'})
              : translate({id: 'chapterCheckIn.actionMark', message: '我学完这章了'})}
          </span>
        </button>
      </div>

      <div className={styles.progressTrack} aria-hidden="true">
        <div className={styles.progressFill} style={{width: `${milestoneProgressPct}%`}} />
      </div>

      <div className={styles.bottomRow}>
        <div className={styles.metrics}>
          <div className={styles.metric}>
            <span className={styles.metricLabel}>
              {translate({id: 'chapterCheckIn.metricChapters', message: '已累计学习'})}
            </span>
            <strong className={styles.metricValue}>
              {formatTemplate(chaptersValueTemplate, {count: learnedCount})}
            </strong>
          </div>
          <div className={styles.metric}>
            <span className={styles.metricLabel}>
              {translate({id: 'chapterCheckIn.metricLabBadges', message: '游乐场徽章'})}
            </span>
            <strong className={styles.metricValue}>
              {formatTemplate(ratioTemplate, {done: unlockedLabBadges, total: labBadges.length})}
            </strong>
          </div>
          <div className={styles.metric}>
            <span className={styles.metricLabel}>
              {translate({id: 'chapterCheckIn.metricReaderBadges', message: '阅读里程碑'})}
            </span>
            <strong className={styles.metricValue}>
              {formatTemplate(ratioTemplate, {done: unlockedReaderBadges, total: readerBadges.length})}
            </strong>
          </div>
        </div>

        <Link to="/labs#labs-badges" className={styles.labsLink}>
          <Award size={15} aria-hidden="true" />
          <span>{translate({id: 'chapterCheckIn.viewLabsLink', message: '查看徽章墙与游乐场'})}</span>
          <ArrowUpRight size={15} aria-hidden="true" />
        </Link>
      </div>

      {!storageOk ? (
        <p className={styles.storageNote} role="status">
          {translate({
            id: 'chapterCheckIn.storageFallback',
            message: '当前环境无法写入本地存储，刷新后打卡状态可能不会保留。',
          })}
        </p>
      ) : null}
    </aside>
  );
}
