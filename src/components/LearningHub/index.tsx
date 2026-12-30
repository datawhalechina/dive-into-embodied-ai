import React, {useEffect, useMemo, useRef, useState} from 'react';
import Link from '@docusaurus/Link';
import useBaseUrl from '@docusaurus/useBaseUrl';
import useBrokenLinks from '@docusaurus/useBrokenLinks';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import Layout from '@theme/Layout';
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  PawPrint,
  Footprints,
  Bot,
  Cpu,
  Brain,
  ScanEye,
  Activity,
  Layers,
  ShieldCheck,
  Play,
  Code2,
  RotateCcw,
  SearchX,
  LayoutGrid,
  GitBranch,
  Sparkles,
} from 'lucide-react';
import {
  foundationGroups,
  planningCourses,
  practiceGroups,
  HARDWARE_TIERS,
  TOPIC_TAGS,
  type Course,
  type HardwareTier,
  type TopicTag,
  type PracticeGroup,
  type FoundationGroup,
} from './data';
import {hubText} from './messages';
import {loadExploredIds} from '../LabsArcade/progress';
import {LABS, type LabId} from '../LabsArcade/data';
import {
  loadLearnedChapterIds,
  stringArraysEqual,
  subscribeLearningProgress,
} from '@site/src/utils/learningProgress';
import ParticleScene from './ParticleScene';
import ModuleDiagram from './ModuleDiagram';
import CategoryMotion from './CategoryMotion';
import SkillTreeView from './SkillTreeView';
import type {HubCardAnchor} from './skillTreeData';
import styles from './styles.module.css';

const icons = {
  quadruped: PawPrint,
  humanoid: Footprints,
  'robot-arm': Bot,
  amd: Cpu,
  decision: Brain,
  control: Activity,
  perception: ScanEye,
  engineering: Layers,
};

type HubText = ReturnType<typeof hubText>;

type FilterState = {
  hardware: HardwareTier | null;
  topics: TopicTag[];
  interactiveOnly: boolean;
};

const EMPTY_FILTER: FilterState = {hardware: null, topics: [], interactiveOnly: false};

function hardwareLabel(tier: HardwareTier, text: HubText): string {
  switch (tier) {
    case 'browser': return text.hardwareBrowser;
    case 'cpu': return text.hardwareCpu;
    case 'gpu': return text.hardwareGpu;
    case 'real': return text.hardwareReal;
  }
}

function topicLabel(topic: TopicTag, text: HubText): string {
  switch (topic) {
    case 'rua': return text.topicRua;
    case 'vla': return text.topicVla;
    case 'rl': return text.topicRl;
    case 'world-model': return text.topicWorldModel;
    case 'humanoid': return text.topicHumanoid;
    case 'quadruped': return text.topicQuadruped;
    case 'arm': return text.topicArm;
    case 'mobile-manipulation': return text.topicMobileManipulation;
  }
}

function matchesFilter(course: Course, filter: FilterState): boolean {
  if (filter.hardware !== null && !course.hardware.includes(filter.hardware)) return false;
  if (filter.topics.length > 0 && !filter.topics.some(topic => course.topics.includes(topic))) return false;
  if (filter.interactiveOnly && !course.interactive) return false;
  return true;
}

function CourseBadges({course, text, showTopics = false}: {course: Course; text: HubText; showTopics?: boolean}) {
  const hasHints = Boolean(course.interactive || course.hasCode);
  const topicText = !course.tags && showTopics && course.topics.length > 0
    ? course.topics.map(topic => topicLabel(topic, text)).join(' · ')
    : undefined;
  const tagText = course.tags ?? topicText;
  if (!course.meta && !hasHints && !tagText) return null;
  return <div className={styles.badgeRow}>
    {course.meta && <span className={`${styles.metaBadge} ${styles[`meta_${course.tone ?? 'free'}`]}`}>{course.meta}</span>}
    {course.interactive && <span className={`${styles.hintBadge} ${styles.hintInteractive}`}>
      <Play size={11} aria-hidden="true" />{text.cardInteractive}
    </span>}
    {course.hasCode && <span className={`${styles.hintBadge} ${styles.hintCode}`}>
      <Code2 size={12} aria-hidden="true" />{text.cardCode}
    </span>}
    {tagText && <span className={styles.tags}>{tagText}</span>}
  </div>;
}

function CourseList({courses, text, showTopics = false}: {courses: Course[]; text: HubText; showTopics?: boolean}) {
  return <ul className={styles.courseList}>{courses.map(course => <li key={course.to}>
    <Link className={styles.courseLink} to={course.to}>
      <div className={styles.courseBody}>
        <h3>{course.title}</h3>
        <CourseBadges course={course} text={text} showTopics={showTopics} />
        {course.description && <p>{course.description}</p>}
      </div>
      <ArrowUpRight size={18} aria-hidden="true" />
    </Link>
    {course.children && <div className={styles.subcourses}>{course.children.map(child => <Link key={child.to} to={child.to}>{child.title}<ArrowUpRight size={13} aria-hidden="true" /></Link>)}</div>}
  </li>)}</ul>;
}

function PracticeSection({
  group,
  filteredCourses,
  text,
}: {
  group: PracticeGroup;
  filteredCourses: Course[];
  text: HubText;
}) {
  useBrokenLinks().collectAnchor(group.id);
  const originalFeatureTo = group.courses[0]?.to;
  const showFeature = filteredCourses.length > 0 && filteredCourses[0].to === originalFeatureTo;
  const feature = showFeature ? filteredCourses[0] : undefined;
  const listCourses = showFeature ? filteredCourses.slice(1) : filteredCourses;
  const imageUrl = useBaseUrl(group.image);

  return <section id={group.id} className={styles.practiceSection} aria-labelledby={`${group.id}-title`} data-hub-section>
    <header className={styles.sectionHeader}>
      <div><p className={styles.eyebrow}>{group.title}</p><h2 id={`${group.id}-title`}>{group.lead}</h2><p className={styles.sectionDescription}>{group.description}</p></div>
      <Link className={styles.textLink} to={group.overview}>{text.allSeries}<ArrowRight size={17} aria-hidden="true" /></Link>
    </header>
    {feature ? <div className={styles.seriesContent}>
      <Link className={styles.feature} to={feature.to}>
        <div className={styles.featureImage}><img src={imageUrl} alt={group.alt} loading="lazy" width="720" height="540" /></div>
        <div className={styles.featureBody}>
          <CourseBadges course={feature} text={text} />
          <h3>{feature.title}</h3>
          <p>{feature.description}</p>
          <span className={styles.textLink}>{text.startCourse}<ArrowUpRight size={17} aria-hidden="true" /></span>
        </div>
      </Link>
      {listCourses.length > 0 && <CourseList courses={listCourses} text={text} />}
    </div> : <div className={styles.seriesListOnly}>
      <CourseList courses={listCourses} text={text} />
    </div>}
  </section>;
}

function FoundationSection({
  group,
  filteredCourses,
  text,
}: {
  group: FoundationGroup;
  filteredCourses: Course[];
  text: HubText;
}) {
  useBrokenLinks().collectAnchor(group.id);
  const Icon = icons[group.id];
  return <section id={group.id} className={styles.module} aria-labelledby={`${group.id}-title`} data-hub-section>
    <div className={styles.moduleHeader}><Icon size={20} aria-hidden="true" /><p>{group.title}</p></div>
    <ModuleDiagram kind={group.id} />
    <h2 id={`${group.id}-title`}>{group.lead}</h2><p className={styles.sectionDescription}>{group.description}</p>
    <CourseList courses={filteredCourses} text={text} showTopics />
    <Link className={styles.textLink} to={group.project}>{text.apply}<ArrowRight size={17} aria-hidden="true" /></Link>
  </section>;
}

function RuaSpotlight({kind, text}: {kind: 'practices' | 'foundations'; text: HubText}) {
  const isPractice = kind === 'practices';
  const links: Array<{label: string; to: string; cross?: boolean}> = isPractice
    ? [
        {label: text.ruaCh2, to: '/docs/foundations/agentic-robotics/rua-runtime-and-safety'},
        {label: text.ruaCh4, to: '/docs/foundations/agentic-robotics/ros2-mcp-and-skill-servers'},
        {label: text.ruaCh8, to: '/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails'},
        {label: text.ruaCh9, to: '/docs/foundations/agentic-robotics/failure-reasoning-and-uncertainty-alignment'},
        {label: text.ruaCrossAsync, to: '/docs/practices/robot-arm/async-rua-latency-sandbox', cross: true},
        {label: text.ruaCrossConformal, to: '/docs/practices/robot-arm/conformal-abstention-sandbox', cross: true},
        {label: text.ruaCh0, to: '/docs/foundations/agentic-robotics/intro'},
      ]
    : [
        {label: text.ruaCh0, to: '/docs/foundations/agentic-robotics/intro'},
        {label: text.ruaCh1, to: '/docs/foundations/agentic-robotics/from-vla-to-rua'},
        {label: text.ruaCh2, to: '/docs/foundations/agentic-robotics/rua-runtime-and-safety'},
        {label: text.ruaCh3, to: '/docs/foundations/agentic-robotics/building-and-evolving-agents'},
        {label: text.ruaCh4, to: '/docs/foundations/agentic-robotics/ros2-mcp-and-skill-servers'},
        {label: text.ruaCh5, to: '/docs/foundations/agentic-robotics/multi-robot-rua-orchestration'},
        {label: text.ruaCh6, to: '/docs/foundations/agentic-robotics/constraint-and-code-as-policies'},
        {label: text.ruaCh7, to: '/docs/foundations/agentic-robotics/realtime-rua-harnesses-and-benchmarks'},
        {label: text.ruaCh8, to: '/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails'},
        {label: text.ruaCh9, to: '/docs/foundations/agentic-robotics/failure-reasoning-and-uncertainty-alignment'},
        {label: text.ruaCrossSandbox, to: '/docs/practices/robot-arm/rua-mcp-sandbox', cross: true},
        {label: text.ruaCrossAsync, to: '/docs/practices/robot-arm/async-rua-latency-sandbox', cross: true},
        {label: text.ruaCrossConformal, to: '/docs/practices/robot-arm/conformal-abstention-sandbox', cross: true},
      ];
  return <section id="rua-spotlight" className={styles.spotlight} aria-labelledby="rua-spotlight-title">
    <div className={styles.spotlightMain}>
      <div className={styles.spotlightEyebrowRow}>
        <span className={styles.spotlightIcon} aria-hidden="true"><ShieldCheck size={20} /></span>
        <span className={`${styles.metaBadge} ${styles.meta_free}`}>{isPractice ? text.ruaPracticesEyebrow : text.ruaFoundationsEyebrow}</span>
        <span className={styles.tags}>{isPractice ? 'MCP · Guardrails · Verifier' : 'Acting · Building · Evolving'}</span>
      </div>
      <h2 id="rua-spotlight-title" className={styles.spotlightTitle}>{isPractice ? text.ruaPracticesTitle : text.ruaFoundationsTitle}</h2>
      <p className={styles.spotlightDescription}>{isPractice ? text.ruaPracticesDescription : text.ruaFoundationsDescription}</p>
      <div className={styles.spotlightActions}>
        <Link className="site-button site-button--primary" to={isPractice ? '/docs/practices/robot-arm/rua-mcp-sandbox' : '/docs/foundations/agentic-robotics/intro'}>
          {isPractice ? text.ruaPracticesCta : text.ruaFoundationsCta}<ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
    </div>
    <div className={styles.spotlightLinks}>
      <p className={styles.spotlightLinksLabel}>{text.ruaQuickLinks}</p>
      <ul aria-label={text.ruaQuickLinks}>
        {links.map(item => <li key={item.to}>
          <Link className={item.cross ? styles.spotlightCrossLink : undefined} to={item.to}>
            <span>{item.label}</span><ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </li>)}
      </ul>
    </div>
  </section>;
}

function FilterBar({
  filter,
  shown,
  total,
  isFiltered,
  text,
  onHardwareChange,
  onTopicToggle,
  onInteractiveToggle,
  onReset,
}: {
  filter: FilterState;
  shown: number;
  total: number;
  isFiltered: boolean;
  text: HubText;
  onHardwareChange: (value: HardwareTier | null) => void;
  onTopicToggle: (value: TopicTag) => void;
  onInteractiveToggle: () => void;
  onReset: () => void;
}) {
  const countLabel = text.filterCount
    .replace('{shown}', String(shown))
    .replace('{total}', String(total));

  return <section className={styles.filterBar} aria-label={text.filterRegionLabel}>
    <div className={styles.filterRow}>
      <div className={styles.filterGroup} role="group" aria-label={text.filterHardwareLabel}>
        <span className={styles.filterLabel}>{text.filterHardwareLabel}</span>
        <div className={styles.pillList}>
          <button
            type="button"
            className={`${styles.filterPill} ${filter.hardware === null ? styles.filterPillActive : ''}`}
            aria-pressed={filter.hardware === null}
            onClick={() => onHardwareChange(null)}
          >
            {text.filterHardwareAll}
          </button>
          {HARDWARE_TIERS.map(tier => <button
            key={tier}
            type="button"
            className={`${styles.filterPill} ${filter.hardware === tier ? styles.filterPillActive : ''}`}
            aria-pressed={filter.hardware === tier}
            onClick={() => onHardwareChange(tier)}
          >
            {hardwareLabel(tier, text)}
          </button>)}
        </div>
      </div>
      <div className={styles.filterMeta}>
        <span className={styles.filterCount} aria-live="polite" aria-atomic="true">{countLabel}</span>
        <button
          type="button"
          className={styles.filterReset}
          onClick={onReset}
          disabled={!isFiltered}
        >
          <RotateCcw size={14} aria-hidden="true" />
          <span>{text.filterReset}</span>
        </button>
      </div>
    </div>
    <div className={styles.filterRow}>
      <div className={styles.filterGroup} role="group" aria-label={text.filterTopicLabel}>
        <span className={styles.filterLabel}>{text.filterTopicLabel}</span>
        <div className={styles.pillList}>
          {TOPIC_TAGS.map(topic => {
            const selected = filter.topics.includes(topic);
            return <button
              key={topic}
              type="button"
              className={`${styles.filterPill} ${selected ? styles.filterPillActive : ''}`}
              aria-pressed={selected}
              onClick={() => onTopicToggle(topic)}
            >
              {topicLabel(topic, text)}
            </button>;
          })}
        </div>
      </div>
      <button
        type="button"
        className={`${styles.interactiveToggle} ${filter.interactiveOnly ? styles.interactiveToggleActive : ''}`}
        aria-pressed={filter.interactiveOnly}
        onClick={onInteractiveToggle}
      >
        <Play size={13} aria-hidden="true" />
        <span>{text.filterInteractiveOnly}</span>
      </button>
    </div>
  </section>;
}

type HubViewMode = 'cards' | 'tree';

function formatViewSummary(template: string, chapters: number, labs: number, totalLabs: number): string {
  return template
    .replace('{chapters}', String(chapters))
    .replace('{labs}', String(labs))
    .replace('{totalLabs}', String(totalLabs));
}

export default function LearningHub({kind}: {kind: 'practices' | 'foundations'}) {
  const {i18n} = useDocusaurusContext();
  const text = useMemo(() => hubText(), [i18n.currentLocale]);
  const isPractice = kind === 'practices';
  const groups = useMemo(
    () => (isPractice ? practiceGroups() : foundationGroups()),
    [isPractice, i18n.currentLocale],
  );
  const planning = useMemo(
    () => (isPractice ? planningCourses() : []),
    [isPractice, i18n.currentLocale],
  );
  const [active, setActive] = useState('');
  const [paused, setPaused] = useState(false);
  const [view, setView] = useState<HubViewMode>('cards');
  const [learnedIds, setLearnedIds] = useState<string[]>([]);
  const [exploredLabIds, setExploredLabIds] = useState<LabId[]>([]);
  const [filter, setFilter] = useState<FilterState>(EMPTY_FILTER);
  const pendingScrollRef = useRef<string | null>(null);

  const isFiltered = filter.hardware !== null || filter.topics.length > 0 || filter.interactiveOnly;

  const filteredGroups = groups
    .map(group => ({group, courses: group.courses.filter(course => matchesFilter(course, filter))}))
    .filter(entry => entry.courses.length > 0);
  const filteredPlanning = planning.filter(course => matchesFilter(course, filter));

  const totalCount = groups.reduce((sum, group) => sum + group.courses.length, 0) + planning.length;
  const shownCount = filteredGroups.reduce((sum, entry) => sum + entry.courses.length, 0) + filteredPlanning.length;
  const visibleIds = new Set(filteredGroups.map(entry => entry.group.id));
  const visibleSectionKey = filteredGroups.map(entry => entry.group.id).join(',');

  const title = isPractice ? text.practices : text.foundations;
  const description = isPractice ? text.practiceDescription : text.foundationDescription;

  const switchView = (nextView: HubViewMode, updateHistory = true) => {
    setView(nextView);
    if (!updateHistory || typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      if (nextView === 'tree') {
        url.searchParams.set('view', 'tree');
      } else {
        url.searchParams.delete('view');
        if (url.hash === '#skill-tree') {
          url.hash = '';
        }
      }
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch {
      // Ignore history mutation errors in restricted environments.
    }
  };

  useEffect(() => {
    const syncViewFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      if (params.get('view') === 'tree' || window.location.hash === '#skill-tree') {
        setView('tree');
      }
    };
    syncViewFromUrl();
    window.addEventListener('hashchange', syncViewFromUrl);
    return () => window.removeEventListener('hashchange', syncViewFromUrl);
  }, []);

  useEffect(() => {
    const syncProgress = () => {
      const nextLearned = loadLearnedChapterIds();
      const nextExplored = loadExploredIds();
      setLearnedIds(prev => (stringArraysEqual(prev, nextLearned) ? prev : nextLearned));
      setExploredLabIds(prev => (stringArraysEqual(prev, nextExplored) ? prev : nextExplored));
    };
    syncProgress();
    return subscribeLearningProgress(syncProgress);
  }, []);

  const resetFilters = () => setFilter(EMPTY_FILTER);
  const handleHardwareChange = (hardware: HardwareTier | null) => setFilter(prev => ({...prev, hardware}));
  const handleTopicToggle = (topic: TopicTag) => setFilter(prev => ({
    ...prev,
    topics: prev.topics.includes(topic) ? prev.topics.filter(item => item !== topic) : [...prev.topics, topic],
  }));
  const handleInteractiveToggle = () => setFilter(prev => ({...prev, interactiveOnly: !prev.interactiveOnly}));

  const handleAnchorClick = (groupId: string) => {
    setActive(groupId);
    const needsSwitch = view !== 'cards';
    const needsReset = !visibleIds.has(groupId);
    if (needsSwitch || needsReset) {
      pendingScrollRef.current = groupId;
      if (needsSwitch) switchView('cards');
      if (needsReset) resetFilters();
    }
  };

  const handleJumpToCategory = (anchor: HubCardAnchor) => {
    const matchingGroup = groups.some(group => group.id === anchor) ? anchor : groups[0]?.id;
    if (!matchingGroup) {
      switchView('cards');
      return;
    }
    handleAnchorClick(matchingGroup);
  };

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const nextView: HubViewMode = view === 'cards' ? 'tree' : 'cards';
      switchView(nextView);
      const nextTabId = nextView === 'tree' ? 'hub-view-tab-tree' : 'hub-view-tab-cards';
      document.getElementById(nextTabId)?.focus();
    }
  };

  useEffect(() => {
    if (view !== 'cards') return;
    const targetId = pendingScrollRef.current;
    if (!targetId) return;
    const target = document.getElementById(targetId);
    if (!target) return;
    pendingScrollRef.current = null;
    target.scrollIntoView({behavior: 'auto', block: 'start'});
  }, [view, visibleSectionKey]);

  useEffect(() => {
    if (view !== 'cards') return undefined;
    const sections = Array.from(document.querySelectorAll<HTMLElement>('[data-hub-section]'));
    if (sections.length === 0) {
      setActive('');
      return undefined;
    }
    const update = () => {
      const threshold = window.innerWidth < 768 ? 100 : 210;
      const eligible = sections
        .map(section => ({id: section.id, top: section.getBoundingClientRect().top}))
        .filter(section => section.top <= threshold);
      if (eligible.length === 0) {
        setActive('');
        return;
      }
      const nearestTop = Math.max(...eligible.map(section => section.top));
      const row = eligible.filter(section => Math.abs(section.top - nearestTop) < 2);
      // Two knowledge modules share a row on desktop. Keep the selected module
      // highlighted rather than always selecting the last DOM sibling.
      setActive(previous => row.some(section => section.id === previous) ? previous : row[0]?.id ?? '');
    };
    let frame = 0;
    const onScroll = () => {if (!frame) frame = requestAnimationFrame(() => {frame = 0; update();});};
    const hash = window.location.hash.slice(1);
    if (sections.some(section => section.id === hash)) setActive(hash);
    update();
    window.addEventListener('scroll', onScroll, {passive: true});
    window.addEventListener('resize', onScroll);
    return () => {cancelAnimationFrame(frame); window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll);};
  }, [kind, view, visibleSectionKey]);

  return <Layout title={title} description={description}>
    <main className={styles.hub} data-learning-hub={kind} data-motion-paused={paused}>
      <nav className={styles.seriesNav} aria-label={isPractice ? text.quickNavigation : text.modulesNavigation}>
        <div className={styles.navInner}><div className={styles.navLinks}>
          {groups.map(group => <a
            href={`#${group.id}`}
            key={group.id}
            data-dimmed={view === 'cards' && isFiltered && !visibleIds.has(group.id) ? 'true' : undefined}
            onClick={event => {
              if (view === 'tree') {
                event.preventDefault();
              }
              handleAnchorClick(group.id);
            }}
            aria-current={view === 'cards' && active === group.id ? 'location' : undefined}
          >
            <CategoryMotion kind={group.id} /><span>{group.title}</span>
          </a>)}
        </div></div>
      </nav>
      <header className={styles.hero}>
        <div className={styles.heroCopy}><p className={styles.eyebrow}>{title}</p><h1>{isPractice ? text.practiceTitle : text.foundationTitle}</h1><p className={styles.heroDescription}>{description}</p>
          <div className={styles.heroActions}>
            <a
              className="site-button site-button--primary"
              href={`#${groups[0].id}`}
              onClick={event => {
                if (view === 'tree') {
                  event.preventDefault();
                }
                handleAnchorClick(groups[0].id);
              }}
            >
              {isPractice ? text.explore : text.exploreTheory}<ArrowDown size={16} aria-hidden="true" />
            </a>
            <Link className={styles.textLink} to={isPractice ? '/simulation' : '/practices'}>{isPractice ? text.simulation : text.viewPractices}<ArrowUpRight size={16} aria-hidden="true" /></Link>
          </div>
        </div><ParticleScene kind={kind} paused={paused} onToggle={() => setPaused(value => !value)} />
      </header>
      <div className={styles.content}>
        <div className={styles.viewSwitchBar}>
          <div
            className={styles.viewTabs}
            role="tablist"
            aria-label={text.viewSwitcherLabel}
            onKeyDown={handleTabKeyDown}
          >
            <button
              id="hub-view-tab-cards"
              type="button"
              role="tab"
              aria-selected={view === 'cards'}
              aria-controls="hub-view-panel-cards"
              tabIndex={view === 'cards' ? 0 : -1}
              className={`${styles.viewTab} ${view === 'cards' ? styles.viewTabActive : ''}`}
              onClick={() => switchView('cards')}
            >
              <LayoutGrid size={16} aria-hidden="true" />
              <span>{text.viewCards}</span>
            </button>
            <button
              id="hub-view-tab-tree"
              type="button"
              role="tab"
              aria-selected={view === 'tree'}
              aria-controls="hub-view-panel-tree"
              tabIndex={view === 'tree' ? 0 : -1}
              className={`${styles.viewTab} ${view === 'tree' ? styles.viewTabActive : ''}`}
              onClick={() => switchView('tree')}
            >
              <GitBranch size={16} aria-hidden="true" />
              <span>{text.viewTree}</span>
            </button>
          </div>
          <div className={styles.viewProgressPill} aria-live="polite">
            <Sparkles size={14} aria-hidden="true" />
            <span>{formatViewSummary(text.viewProgressSummary, learnedIds.length, exploredLabIds.length, LABS.length)}</span>
          </div>
        </div>
        {view === 'tree' ? <div id="hub-view-panel-tree" role="tabpanel" aria-labelledby="hub-view-tab-tree">
          <SkillTreeView
            kind={kind}
            text={text}
            motionPaused={paused}
            onJumpToCategory={handleJumpToCategory}
          />
        </div> : <div id="hub-view-panel-cards" role="tabpanel" aria-labelledby="hub-view-tab-cards">
        {!isPractice && <div className={styles.loop} role="group" aria-label={text.loop}>
          {[text.observation, text.policy, text.action, text.feedback].map((label, index) => <React.Fragment key={label}>
            {index > 0 && <ArrowRight size={18} aria-hidden="true" />}<span>{label}</span>
          </React.Fragment>)}
        </div>}
        <FilterBar
          filter={filter}
          shown={shownCount}
          total={totalCount}
          isFiltered={isFiltered}
          text={text}
          onHardwareChange={handleHardwareChange}
          onTopicToggle={handleTopicToggle}
          onInteractiveToggle={handleInteractiveToggle}
          onReset={resetFilters}
        />
        {!isFiltered && <RuaSpotlight kind={kind} text={text} />}
        {shownCount === 0 ? <section className={styles.emptyState} aria-label={text.emptyTitle}>
          <span className={styles.emptyIcon} aria-hidden="true"><SearchX size={28} /></span>
          <h2>{text.emptyTitle}</h2>
          <p>{text.emptyDescription}</p>
          <div className={styles.emptyActions}>
            <button type="button" className="site-button site-button--primary" onClick={resetFilters}>
              <RotateCcw size={15} aria-hidden="true" />{text.emptyReset}
            </button>
            <Link className={styles.textLink} to={isPractice ? '/foundations' : '/practices'}>
              {isPractice ? text.viewFoundations : text.viewPractices}<ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </section> : <>
          {filteredGroups.length > 0 && <div className={isPractice ? styles.practiceGroups : styles.moduleGrid}>
            {isPractice
              ? filteredGroups.map(entry => <PracticeSection key={entry.group.id} group={entry.group as PracticeGroup} filteredCourses={entry.courses} text={text} />)
              : filteredGroups.map(entry => <FoundationSection key={entry.group.id} group={entry.group as FoundationGroup} filteredCourses={entry.courses} text={text} />)}
          </div>}
          {isPractice && filteredPlanning.length > 0 && <aside className={styles.planning}>
            <div><h2>{text.planning}</h2><p>{text.planningDescription}</p></div>
            <div className={styles.planningLinks}>
              {filteredPlanning.map(item => <Link key={item.to} to={item.to}>
                <span>{item.title}</span><ArrowUpRight size={16} aria-hidden="true" />
              </Link>)}
            </div>
          </aside>}
        </>}
        </div>}
        <section className={styles.bridge}>
          <h2>{text.bridgeTitle}</h2><p>{isPractice ? text.bridgePractice : text.bridgeTheory}</p>
          <Link className="site-button site-button--primary" to={isPractice ? '/foundations' : '/practices'}>{isPractice ? text.viewFoundations : text.viewPractices}<ArrowRight size={16} aria-hidden="true" /></Link>
        </section>
        {i18n.currentLocale !== i18n.defaultLocale && <p className={styles.scope}>{text.scope}</p>}
      </div>
    </main>
  </Layout>;
}
