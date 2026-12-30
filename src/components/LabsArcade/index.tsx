import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import Link from '@docusaurus/Link';
import useBrokenLinks from '@docusaurus/useBrokenLinks';
import clsx from 'clsx';
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  BookOpen,
  BookmarkCheck,
  CheckCircle2,
  Circle,
  Clock,
  Compass,
  ExternalLink,
  Flame,
  Gamepad2,
  Play,
  Rocket,
  RotateCcw,
  Search,
  ShieldCheck,
  Shuffle,
  Sparkles,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import {
  CATEGORY_ORDER,
  LABS,
  QUADDLE_LESSON_HREF,
  SIMULATION_ROUTE_HREF,
  SIM_ROBOT_SUMMARIES,
  VALID_LAB_IDS,
  type LabCategoryId,
  type LabId,
  type LabMeta,
} from './data';
import {labsText} from './messages';
import {
  computeBadges,
  loadExploredIds,
  markExplored,
  resetStoredProgress,
  saveExploredIds,
  toggleExplored,
  type BadgeId,
} from './progress';
import {
  computeReaderBadges,
  loadLearnedChapterIds,
  resetLearnedChapterIds,
  stringArraysEqual,
  subscribeLearningProgress,
  type ReaderBadgeId,
} from '@site/src/utils/learningProgress';
import {LabPreview} from './LabPreviews';
import {LabRunner} from './LabRunner';
import styles from './styles.module.css';

type CategoryFilter = 'all' | LabCategoryId;
type LocaleFilter = 'all' | 'trilingual' | 'zh-ui';
type StatusFilter = 'all' | 'todo' | 'done';

function formatTemplate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));
}

function parseLabIdFromHash(rawHash: string): LabId | null {
  if (!rawHash.startsWith('#lab-')) return null;
  let decoded = rawHash.slice('#lab-'.length);
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    return null;
  }
  return VALID_LAB_IDS.has(decoded as LabId) ? (decoded as LabId) : null;
}

function BadgeGlyph({id}: {id: BadgeId}) {
  switch (id) {
    case 'first-spark':
      return <Flame size={18} aria-hidden="true" />;
    case 'safety-keeper':
      return <ShieldCheck size={18} aria-hidden="true" />;
    case 'brain-tamer':
      return <Sparkles size={18} aria-hidden="true" />;
    case 'balance-master':
      return <Award size={18} aria-hidden="true" />;
    case 'pathfinder':
      return <Compass size={18} aria-hidden="true" />;
    case 'arcade-clear':
      return <Trophy size={18} aria-hidden="true" />;
  }
}

function ReaderBadgeGlyph({id}: {id: ReaderBadgeId}) {
  switch (id) {
    case 'chapter-starter':
      return <BookOpen size={18} aria-hidden="true" />;
    case 'chapter-scholar':
      return <BookmarkCheck size={18} aria-hidden="true" />;
    case 'chapter-trailblazer':
      return <Rocket size={18} aria-hidden="true" />;
  }
}

export default function LabsArcade(): React.JSX.Element {
  const brokenLinks = useBrokenLinks();
  for (const lab of LABS) {
    brokenLinks.collectAnchor(`lab-${lab.id}`);
  }

  const text = useMemo(() => labsText(), []);
  const [exploredIds, setExploredIds] = useState<LabId[]>([]);
  const exploredIdsRef = useRef<LabId[]>([]);
  const [learnedChapterIds, setLearnedChapterIds] = useState<string[]>([]);
  const [storageOk, setStorageOk] = useState(true);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmClearChapters, setConfirmClearChapters] = useState(false);

  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [localeFilter, setLocaleFilter] = useState<LocaleFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeLabId, setActiveLabId] = useState<LabId | null>(null);

  useEffect(() => {
    const syncProgress = () => {
      const nextExplored = loadExploredIds();
      const nextLearned = loadLearnedChapterIds();
      exploredIdsRef.current = nextExplored;
      setExploredIds((prev) => (stringArraysEqual(prev, nextExplored) ? prev : nextExplored));
      setLearnedChapterIds((prev) => (stringArraysEqual(prev, nextLearned) ? prev : nextLearned));
    };

    syncProgress();
    return subscribeLearningProgress(syncProgress);
  }, []);

  const exploredSet = useMemo(() => new Set<LabId>(exploredIds), [exploredIds]);

  const categoryCounts = useMemo(() => {
    const counts: Record<LabCategoryId, number> = {
      safety: 0,
      vla: 0,
      physics: 0,
      navigation: 0,
      rl: 0,
    };
    for (const lab of LABS) {
      counts[lab.category] += 1;
    }
    return counts;
  }, []);

  const badges = useMemo(() => computeBadges(exploredIds, LABS), [exploredIds]);
  const unlockedBadgesCount = useMemo(() => badges.filter((badge) => badge.unlocked).length, [badges]);
  const learnedCount = learnedChapterIds.length;
  const readerBadges = useMemo(() => computeReaderBadges(learnedCount), [learnedCount]);
  const unlockedReaderCount = useMemo(
    () => readerBadges.filter((badge) => badge.unlocked).length,
    [readerBadges],
  );
  const totalLabs = LABS.length;
  const exploredCount = exploredIds.length;
  const progressPercent = totalLabs > 0 ? Math.round((exploredCount / totalLabs) * 100) : 0;

  const commitExplored = useCallback((next: LabId[]) => {
    exploredIdsRef.current = next;
    setExploredIds(next);
    setStorageOk(saveExploredIds(next));
  }, []);

  const handleOpenLab = useCallback(
    (labId: LabId) => {
      setActiveLabId(labId);
      const current = exploredIdsRef.current;
      if (current.includes(labId)) return;
      commitExplored(markExplored(current, labId));
    },
    [commitExplored],
  );

  const handleCloseLab = useCallback(() => {
    setActiveLabId(null);
    if (typeof window === 'undefined') return;
    if (window.location.hash.startsWith('#lab-')) {
      try {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      } catch {
        // Ignore history mutation errors in restricted environments.
      }
    }
  }, []);

  useEffect(() => {
    const openFromHash = () => {
      const targetId = parseLabIdFromHash(window.location.hash);
      if (targetId) {
        handleOpenLab(targetId);
      }
    };
    openFromHash();
    window.addEventListener('hashchange', openFromHash);
    window.addEventListener('popstate', openFromHash);
    return () => {
      window.removeEventListener('hashchange', openFromHash);
      window.removeEventListener('popstate', openFromHash);
    };
  }, [handleOpenLab]);

  const handleToggleExplored = useCallback(
    (labId: LabId) => {
      const next = toggleExplored(exploredIdsRef.current, labId);
      commitExplored(next);
    },
    [commitExplored],
  );

  const handleResetProgress = useCallback(() => {
    const cleared = resetStoredProgress();
    exploredIdsRef.current = cleared;
    setExploredIds(cleared);
    setConfirmReset(false);
  }, []);

  const handleClearChapters = useCallback(() => {
    setLearnedChapterIds(resetLearnedChapterIds());
    setConfirmClearChapters(false);
  }, []);

  const handleRandomLaunch = useCallback(() => {
    const unexplored = LABS.filter((lab) => !exploredSet.has(lab.id));
    const pool = unexplored.length > 0 ? unexplored : LABS;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    if (picked) handleOpenLab(picked.id);
  }, [exploredSet, handleOpenLab]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const hasFilters =
    categoryFilter !== 'all' ||
    localeFilter !== 'all' ||
    statusFilter !== 'all' ||
    normalizedQuery.length > 0;

  const filteredLabs = useMemo(() => {
    return LABS.filter((lab) => {
      if (categoryFilter !== 'all' && lab.category !== categoryFilter) return false;
      if (localeFilter !== 'all' && lab.localeSupport !== localeFilter) return false;
      const isDone = exploredSet.has(lab.id);
      if (statusFilter === 'done' && !isDone) return false;
      if (statusFilter === 'todo' && isDone) return false;
      if (!normalizedQuery) return true;
      const labCopy = text.labs[lab.id];
      const catLabel = text.categories[lab.category].label;
      const haystack = `${labCopy.title} ${labCopy.tagline} ${labCopy.tags} ${lab.componentKey} ${catLabel}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [categoryFilter, localeFilter, statusFilter, normalizedQuery, exploredSet, text]);

  const activeLab: LabMeta | null = useMemo(
    () => (activeLabId ? LABS.find((lab) => lab.id === activeLabId) ?? null : null),
    [activeLabId],
  );

  const resetAllFilters = useCallback(() => {
    setCategoryFilter('all');
    setLocaleFilter('all');
    setStatusFilter('all');
    setSearchQuery('');
  }, []);

  const getDifficultyLabel = (difficulty: LabMeta['difficulty']) => {
    if (difficulty === 'beginner') return text.difficultyBeginner;
    if (difficulty === 'intermediate') return text.difficultyIntermediate;
    return text.difficultyAdvanced;
  };

  const symmetricBento = !normalizedQuery && localeFilter === 'all' && statusFilter === 'all';

  return (
    <div className={styles.arcade} data-labs-arcade="true">
      {/* Blueprint coordinate-grid Hero */}
      <section className={styles.heroBand} aria-labelledby="labs-hero">
        <div className={styles.container}>
          <div className={styles.heroGrid}>
            <div className={styles.heroCopy}>
              <p className={styles.eyebrow}>
                <Gamepad2 size={15} aria-hidden="true" />
                <span>{text.heroEyebrow}</span>
              </p>
              <h1 id="labs-hero" className={styles.heroTitle}>
                {text.heroTitle}
              </h1>
              <p className={styles.heroSubtitle}>{text.heroSubtitle}</p>
              <div className={styles.heroActions}>
                <button
                  type="button"
                  className={clsx('site-button site-button--primary', styles.heroPrimaryBtn)}
                  onClick={handleRandomLaunch}
                >
                  <Shuffle size={16} aria-hidden="true" />
                  <span>{text.heroStartRandom}</span>
                </button>
                <a href="#labs-catalog" className={styles.secondaryButton}>
                  <span>{text.heroJumpCatalog}</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </a>
                <Link to={SIMULATION_ROUTE_HREF} className={styles.textLink}>
                  <span>{text.heroSimulationLink}</span>
                  <ArrowUpRight size={16} aria-hidden="true" />
                </Link>
              </div>
            </div>

            <aside className={styles.telemetryCard} aria-label={text.telemetryTitle}>
              <div className={styles.telemetryTop}>
                <div
                  className={styles.progressRing}
                  style={{'--progress-deg': `${Math.round((progressPercent / 100) * 360)}deg`} as React.CSSProperties}
                  aria-hidden="true"
                >
                  <div className={styles.progressRingInner}>
                    <strong>{progressPercent}%</strong>
                  </div>
                </div>
                <div className={styles.telemetryStats}>
                  <h2 id="labs-progress" className={styles.telemetryTitle}>
                    {text.telemetryTitle}
                  </h2>
                  <p className={styles.telemetrySubtitle}>{text.telemetrySubtitle}</p>
                  <div className={styles.telemetryMetricRow}>
                    <div className={styles.telemetryMetric}>
                      <span>{text.telemetryExplored}</span>
                      <strong>
                        {formatTemplate(text.telemetryRatio, {done: exploredCount, total: totalLabs})}
                      </strong>
                    </div>
                    <div className={styles.telemetryMetric}>
                      <span>{text.telemetryBadges}</span>
                      <strong>
                        {formatTemplate(text.telemetryRatio, {done: unlockedBadgesCount, total: badges.length})}
                      </strong>
                    </div>
                    <div className={styles.telemetryMetric}>
                      <span>{text.telemetryChaptersLearned}</span>
                      <strong>{learnedCount}</strong>
                    </div>
                  </div>
                </div>
              </div>

              <div className={styles.telemetryBarTrack} aria-hidden="true">
                <div className={styles.telemetryBarFill} style={{width: `${progressPercent}%`}} />
              </div>

              <div className={styles.telemetryFooter}>
                <span className={styles.telemetryStorageNote}>{storageOk ? '' : text.telemetryStorageNote}</span>
                {confirmReset ? (
                  <div className={styles.resetConfirmGroup}>
                    <button type="button" className={styles.resetConfirmBtn} onClick={handleResetProgress}>
                      {text.telemetryResetConfirm}
                    </button>
                    <button type="button" className={styles.resetCancelBtn} onClick={() => setConfirmReset(false)}>
                      {text.telemetryResetCancel}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className={styles.resetBtn}
                    onClick={() => setConfirmReset(true)}
                    disabled={exploredCount === 0}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    <span>{text.telemetryReset}</span>
                  </button>
                )}
              </div>
            </aside>
          </div>
        </div>
      </section>

      <div className={styles.container}>
        {/* Honest Quaddle 46-skill companion callout */}
        <section className={styles.quaddleBanner} aria-labelledby="labs-quaddle-tip">
          <div className={styles.quaddleBannerBody}>
            <span className={styles.quaddlePill} id="labs-quaddle-tip">
              {text.quaddleTipLabel}
            </span>
            <p className={styles.quaddleText}>{text.quaddleTipBody}</p>
          </div>
          <div className={styles.quaddleBannerAction}>
            <span className={styles.quaddleMeta}>{text.quaddleTipMeta}</span>
            <Link to={QUADDLE_LESSON_HREF} className={styles.quaddleLink}>
              <span>{text.quaddleTipCta}</span>
              <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </section>

        {/* 6 Achievement Badges */}
        <section className={styles.section} aria-labelledby="labs-badges">
          <div className={styles.sectionHead}>
            <h2 id="labs-badges" className={styles.sectionTitle}>
              {text.badgesSectionTitle}
            </h2>
            <p className={styles.sectionSubtitle}>{text.badgesSectionSubtitle}</p>
          </div>
          <ul className={styles.badgeGrid}>
            {badges.map((badge) => {
              const copy = text.badges[badge.id];
              const pct = badge.target > 0 ? Math.min(100, Math.round((badge.current / badge.target) * 100)) : 0;
              return (
                <li
                  key={badge.id}
                  className={clsx(styles.badgeCard, badge.unlocked && styles.badgeCardUnlocked)}
                  style={{'--badge-accent': badge.accent} as React.CSSProperties}
                >
                  <div className={styles.badgeTop}>
                    <span className={styles.badgeIconWrap}>
                      <BadgeGlyph id={badge.id} />
                    </span>
                    <span className={styles.badgeStatus}>
                      {badge.unlocked ? text.badgeUnlocked : text.badgeLocked}
                    </span>
                  </div>
                  <h3 className={styles.badgeTitle}>{copy.title}</h3>
                  <p className={styles.badgeDesc}>{copy.desc}</p>
                  <div className={styles.badgeMeterRow}>
                    <div className={styles.badgeMeterTrack} aria-hidden="true">
                      <div className={styles.badgeMeterFill} style={{width: `${pct}%`}} />
                    </div>
                    <span className={styles.badgeCount}>
                      {formatTemplate(text.badgeProgress, {current: badge.current, target: badge.target})}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className={styles.readerMilestonesWrap}>
            <div className={styles.readerMilestonesHead}>
              <div className={styles.readerMilestonesIntro}>
                <h3 id="labs-reader-milestones" className={styles.readerMilestonesTitle}>
                  {text.readerMilestonesTitle}
                </h3>
                <p className={styles.readerMilestonesSubtitle}>{text.readerMilestonesSubtitle}</p>
              </div>
              <div className={styles.readerMilestonesActions}>
                <span className={styles.readerSummaryPill}>
                  {formatTemplate(text.readerMilestonesSummary, {
                    count: learnedCount,
                    done: unlockedReaderCount,
                    total: readerBadges.length,
                  })}
                </span>
                <Link to="/docs/introduction/intro" className={styles.readerStartLink}>
                  <span>{text.readerStartReading}</span>
                  <ArrowUpRight size={15} aria-hidden="true" />
                </Link>
                {confirmClearChapters ? (
                  <div className={styles.resetConfirmGroup}>
                    <button
                      type="button"
                      className={styles.resetConfirmBtn}
                      onClick={handleClearChapters}
                    >
                      {text.readerClearConfirm}
                    </button>
                    <button
                      type="button"
                      className={styles.resetCancelBtn}
                      onClick={() => setConfirmClearChapters(false)}
                    >
                      {text.readerClearCancel}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className={styles.resetBtn}
                    onClick={() => setConfirmClearChapters(true)}
                    disabled={learnedCount === 0}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    <span>{text.readerClear}</span>
                  </button>
                )}
              </div>
            </div>

            <ul className={styles.readerMilestoneGrid}>
              {readerBadges.map((badge) => {
                const copy = text.readerBadges[badge.id];
                const pct = badge.target > 0 ? Math.min(100, Math.round((badge.current / badge.target) * 100)) : 0;
                return (
                  <li
                    key={badge.id}
                    className={clsx(styles.readerMilestoneCard, badge.unlocked && styles.readerMilestoneUnlocked)}
                    data-reader-badge={badge.id}
                    style={{'--badge-accent': badge.accent} as React.CSSProperties}
                  >
                    <div className={styles.badgeTop}>
                      <span className={styles.readerIconWrap}>
                        <ReaderBadgeGlyph id={badge.id} />
                      </span>
                      <span className={styles.badgeStatus}>
                        {badge.unlocked ? text.badgeUnlocked : text.badgeLocked}
                      </span>
                    </div>
                    <h4 className={styles.badgeTitle}>{copy.title}</h4>
                    <p className={styles.badgeDesc}>{copy.desc}</p>
                    <div className={styles.badgeMeterRow}>
                      <div className={styles.badgeMeterTrack} aria-hidden="true">
                        <div className={styles.readerMeterFill} style={{width: `${pct}%`}} />
                      </div>
                      <span className={styles.badgeCount}>
                        {formatTemplate(text.badgeProgress, {current: badge.current, target: badge.target})}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        {/* Bento Catalog */}
        <section className={styles.section} aria-labelledby="labs-catalog">
          <div className={styles.sectionHead}>
            <h2 id="labs-catalog" className={styles.sectionTitle}>
              {text.catalogTitle}
            </h2>
            <p className={styles.sectionSubtitle}>{text.catalogSubtitle}</p>
          </div>

          <div className={styles.filterPanel}>
            <div className={styles.searchRow}>
              <label htmlFor="labs-search-input" className={styles.srOnly}>
                {text.searchLabel}
              </label>
              <div className={styles.searchBox}>
                <Search size={18} className={styles.searchIcon} aria-hidden="true" />
                <input
                  id="labs-search-input"
                  type="search"
                  className={styles.searchInput}
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder={text.searchPlaceholder}
                />
                {searchQuery ? (
                  <button
                    type="button"
                    className={styles.searchClear}
                    onClick={() => setSearchQuery('')}
                    aria-label={text.filterReset}
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                ) : null}
              </div>
              <div className={styles.resultMeta}>
                <span className={styles.resultCount}>
                  {formatTemplate(text.filterResultCount, {shown: filteredLabs.length, total: totalLabs})}
                </span>
                <button
                  type="button"
                  className={styles.filterResetBtn}
                  onClick={resetAllFilters}
                  disabled={!hasFilters}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  <span>{text.filterReset}</span>
                </button>
              </div>
            </div>

            <div className={styles.filterRow} role="group" aria-label={text.categoryGroupLabel}>
              <span className={styles.filterLabel}>{text.categoryGroupLabel}</span>
              <div className={styles.pillRow}>
                <button
                  type="button"
                  className={clsx(styles.filterPill, categoryFilter === 'all' && styles.filterPillActive)}
                  aria-pressed={categoryFilter === 'all'}
                  onClick={() => setCategoryFilter('all')}
                >
                  <span>{text.categoryAll}</span>
                  <span className={styles.pillCount}>{totalLabs}</span>
                </button>
                {CATEGORY_ORDER.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    className={clsx(styles.filterPill, categoryFilter === cat.id && styles.filterPillActive)}
                    aria-pressed={categoryFilter === cat.id}
                    onClick={() => setCategoryFilter(cat.id)}
                  >
                    <span>{text.categories[cat.id].label}</span>
                    <span className={styles.pillCount}>{categoryCounts[cat.id]}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className={styles.filterSubRows}>
              <div className={styles.filterRow} role="group" aria-label={text.localeGroupLabel}>
                <span className={styles.filterLabel}>{text.localeGroupLabel}</span>
                <div className={styles.pillRow}>
                  {(
                    [
                      ['all', text.localeAll],
                      ['trilingual', text.localeTrilingual],
                      ['zh-ui', text.localeZhUi],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      className={clsx(styles.filterPill, localeFilter === value && styles.filterPillActive)}
                      aria-pressed={localeFilter === value}
                      onClick={() => setLocaleFilter(value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className={styles.filterRow} role="group" aria-label={text.statusGroupLabel}>
                <span className={styles.filterLabel}>{text.statusGroupLabel}</span>
                <div className={styles.pillRow}>
                  {(
                    [
                      ['all', text.statusAll],
                      ['todo', text.statusTodo],
                      ['done', text.statusDone],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      className={clsx(styles.filterPill, statusFilter === value && styles.filterPillActive)}
                      aria-pressed={statusFilter === value}
                      onClick={() => setStatusFilter(value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {filteredLabs.length === 0 ? (
            <div className={styles.emptyState}>
              <Search size={30} aria-hidden="true" />
              <h3>{text.emptyTitle}</h3>
              <p>{text.emptyBody}</p>
              <button type="button" className="site-button site-button--primary" onClick={resetAllFilters}>
                {text.emptyReset}
              </button>
            </div>
          ) : (
            <div className={styles.bentoGrid}>
              {filteredLabs.map((lab) => {
                const copy = text.labs[lab.id];
                const isDone = exploredSet.has(lab.id);
                const isFeatured = Boolean(lab.featured && symmetricBento);
                const isWide =
                  !isFeatured &&
                  symmetricBento &&
                  ((lab.category === 'safety' &&
                    (categoryFilter === 'all' || categoryFilter === 'safety')) ||
                    (lab.category === 'navigation' &&
                      (categoryFilter === 'all' || categoryFilter === 'navigation')));
                const spanMode = isFeatured ? '12' : isWide ? '6' : '4';

                return (
                  <article
                    key={lab.id}
                    id={`lab-${lab.id}`}
                    className={clsx(
                      styles.card,
                      isFeatured && styles.cardFeatured,
                      isDone && styles.cardExplored,
                    )}
                    data-span={spanMode}
                    style={{'--card-accent': lab.accent, scrollMarginTop: '5.5rem'} as React.CSSProperties}
                  >
                    <button
                      type="button"
                      className={styles.previewButton}
                      onClick={() => handleOpenLab(lab.id)}
                      aria-label={`${copy.title} — ${text.cardOpenLab}`}
                    >
                      <div className={styles.previewStage}>
                        <LabPreview id={lab.id} />
                      </div>
                    </button>

                    <div className={styles.cardBody}>
                      <div className={styles.cardTopMeta}>
                        <span className={styles.categoryChip} style={{'--chip-accent': lab.accent} as React.CSSProperties}>
                          {text.categories[lab.category].label}
                        </span>
                        {lab.featured ? <span className={styles.featuredChip}>{text.badgeFeatured}</span> : null}
                        <span
                          className={clsx(
                            styles.localeChip,
                            lab.localeSupport === 'zh-ui' ? styles.localeChipZh : styles.localeChipTri,
                          )}
                        >
                          {lab.localeSupport === 'trilingual' ? text.badgeTrilingual : text.badgeZhUi}
                        </span>
                      </div>

                      <h3 className={styles.cardTitle}>
                        <button
                          type="button"
                          className={styles.cardTitleBtn}
                          onClick={() => handleOpenLab(lab.id)}
                        >
                          {copy.title}
                        </button>
                      </h3>

                      <p className={styles.cardDesc}>{copy.tagline}</p>

                      {isFeatured ? (
                        <ul className={styles.featuredRobotList} aria-label={text.simPanelStatsHint}>
                          {SIM_ROBOT_SUMMARIES.map((robot) => (
                            <li key={robot.id} className={styles.featuredRobotPill}>
                              <span
                                className={styles.featuredRobotDot}
                                style={{backgroundColor: robot.accent}}
                                aria-hidden="true"
                              />
                              <span>{robot.name}</span>
                              <small>{robot.height}</small>
                            </li>
                          ))}
                        </ul>
                      ) : null}

                      <div className={styles.cardInfoRow}>
                        <span className={styles.cardInfoItem}>{getDifficultyLabel(lab.difficulty)}</span>
                        <span className={styles.cardInfoItem}>
                          <Clock size={13} aria-hidden="true" />
                          <span>{formatTemplate(text.durationMinutes, {minutes: lab.minutes})}</span>
                        </span>
                        <span className={styles.cardTags}>{copy.tags}</span>
                      </div>

                      <div className={styles.cardActions}>
                        <button
                          type="button"
                          className={styles.openLabBtn}
                          onClick={() => handleOpenLab(lab.id)}
                        >
                          <Play size={15} aria-hidden="true" />
                          <span>{text.cardOpenLab}</span>
                        </button>

                        <Link to={lab.docHref} className={styles.cardLink}>
                          <BookOpen size={14} aria-hidden="true" />
                          <span>{text.cardReadDoc}</span>
                        </Link>

                        {lab.standaloneHref ? (
                          <Link to={lab.standaloneHref} className={styles.cardLink}>
                            <ExternalLink size={14} aria-hidden="true" />
                            <span>{text.cardStandalone}</span>
                          </Link>
                        ) : null}

                        <button
                          type="button"
                          className={clsx(styles.doneToggleBtn, isDone && styles.doneToggleBtnActive)}
                          aria-pressed={isDone}
                          aria-label={`${copy.title}: ${isDone ? text.cardMarkTodo : text.cardMarkDone}`}
                          title={isDone ? text.cardMarkTodo : text.cardMarkDone}
                          onClick={() => handleToggleExplored(lab.id)}
                        >
                          {isDone ? <CheckCircle2 size={16} aria-hidden="true" /> : <Circle size={16} aria-hidden="true" />}
                          <span>{isDone ? text.cardDoneLabel : text.cardTodoLabel}</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <LabRunner
        lab={activeLab}
        explored={activeLab ? exploredSet.has(activeLab.id) : false}
        onToggleExplored={handleToggleExplored}
        onClose={handleCloseLab}
        text={text}
      />
    </div>
  );
}
