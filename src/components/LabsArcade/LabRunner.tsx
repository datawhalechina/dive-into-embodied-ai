import React, {Suspense, useEffect, useRef, useState} from 'react';
import BrowserOnly from '@docusaurus/BrowserOnly';
import Link from '@docusaurus/Link';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import clsx from 'clsx';
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Circle,
  ExternalLink,
  Gamepad2,
  Languages,
  Loader2,
  X,
} from 'lucide-react';
import {
  QUADDLE_LESSON_HREF,
  SIMULATION_ROUTE_HREF,
  SIM_ROBOT_SUMMARIES,
  type LabId,
  type LabMeta,
} from './data';
import type {LabsMessages} from './messages';
import styles from './styles.module.css';

type AnyComponent = React.ComponentType<Record<string, never>>;

const LAZY_LABS: Partial<Record<LabId, React.LazyExoticComponent<AnyComponent>>> = {
  'rua-safety': React.lazy(
    () => import('@site/src/components/docs/practices/RuaSafetyPlayground') as Promise<{default: AnyComponent}>,
  ),
  'cbf-safety-filter': React.lazy(
    () => import('@site/src/components/docs/practices/CbfSafetyFilterPlayground') as Promise<{default: AnyComponent}>,
  ),
  'safety-envelope': React.lazy(
    () => import('@site/src/components/docs/practices/SafetyEnvelopePlayground') as Promise<{default: AnyComponent}>,
  ),
  'async-rua-latency': React.lazy(
    () =>
      import('@site/src/components/docs/practices/AsyncRuaLatencyPlayground') as Promise<{
        default: AnyComponent;
      }>,
  ),
  'action-chunking': React.lazy(
    () => import('@site/src/components/docs/foundations/vla/ActionChunkingPlayground') as Promise<{default: AnyComponent}>,
  ),
  'tri-rate-timeline': React.lazy(
    () => import('@site/src/components/docs/foundations/vla/TriRateTimelinePlayground') as Promise<{default: AnyComponent}>,
  ),
  'rekep-constraint': React.lazy(
    () => import('@site/src/components/docs/practices/RekepConstraintPlayground') as Promise<{default: AnyComponent}>,
  ),
  'lipm-balance': React.lazy(
    () => import('@site/src/components/docs/practices/LipmBalancePlayground') as Promise<{default: AnyComponent}>,
  ),
  'sysid-actuator': React.lazy(
    () => import('@site/src/components/docs/practices/SysidActuatorPlayground') as Promise<{default: AnyComponent}>,
  ),
  'bimanual-impedance': React.lazy(
    () => import('@site/src/components/docs/practices/BimanualImpedancePlayground') as Promise<{default: AnyComponent}>,
  ),
  'cs123-pd': React.lazy(
    () => import('@site/src/components/docs/projects/cs123/pid-control/PdPlayground') as Promise<{default: AnyComponent}>,
  ),
  'cs123-fk': React.lazy(
    () => import('@site/src/components/docs/projects/cs123/forward-kinematics/FkPlayground') as Promise<{default: AnyComponent}>,
  ),
  'cs123-ik': React.lazy(
    () => import('@site/src/components/docs/projects/cs123/inverse-kinematics/IkPlayground') as Promise<{default: AnyComponent}>,
  ),
  'mpc-nav': React.lazy(
    () => import('@site/src/components/docs/practices/MpcNavPlayground') as Promise<{default: AnyComponent}>,
  ),
  'vln-topo': React.lazy(
    () => import('@site/src/components/docs/practices/VlnTopoPlayground') as Promise<{default: AnyComponent}>,
  ),
  'whole-body-ik': React.lazy(
    () => import('@site/src/components/docs/practices/WholeBodyIkPlayground') as Promise<{default: AnyComponent}>,
  ),
  'sensor-calibration': React.lazy(
    () =>
      import('@site/src/components/docs/foundations/perception/SensorCalibrationPlayground') as Promise<{
        default: AnyComponent;
      }>,
  ),
  'dqn-viz': React.lazy(
    () => import('@site/src/components/docs/tutorial/rl/dqn/DqnViz') as Promise<{default: AnyComponent}>,
  ),
  'cartpole-pyodide': React.lazy(
    () => import('@site/src/components/docs/tutorial/simulation/gymnasium/CartPolePyodide') as Promise<{
      default: AnyComponent;
    }>,
  ),
};

const MicroDuckRewardLab = React.lazy(() =>
  import('@site/src/components/docs/practices/MicroDuckLesson').then((mod) => ({
    default: (mod as {RewardLab: AnyComponent}).RewardLab,
  })),
);

const MicroDuckTrainingLoop = React.lazy(() =>
  import('@site/src/components/docs/practices/MicroDuckLesson').then((mod) => ({
    default: (mod as {TrainingLoop: AnyComponent}).TrainingLoop,
  })),
);

const MicroDuckActionGallery = React.lazy(() =>
  import('@site/src/components/docs/practices/MicroDuckLesson').then((mod) => ({
    default: (mod as {ActionGallery: AnyComponent}).ActionGallery,
  })),
);

type DuckTabId = 'reward' | 'loop' | 'gallery';

interface BoundaryProps {
  lab: LabMeta;
  text: LabsMessages;
  children: React.ReactNode;
}

interface BoundaryState {
  hasError: boolean;
}

class LabErrorBoundary extends React.Component<BoundaryProps, BoundaryState> {
  constructor(props: BoundaryProps) {
    super(props);
    this.state = {hasError: false};
  }

  static getDerivedStateFromError(): BoundaryState {
    return {hasError: true};
  }

  componentDidUpdate(prevProps: BoundaryProps) {
    if (prevProps.lab.id !== this.props.lab.id && this.state.hasError) {
      this.setState({hasError: false});
    }
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    const {lab, text} = this.props;
    return (
      <div className={styles.runnerFallback} role="alert">
        <AlertTriangle size={28} aria-hidden="true" />
        <h3>{text.runnerErrorTitle}</h3>
        <p>{text.runnerErrorBody}</p>
        <div className={styles.runnerFallbackActions}>
          <Link to={lab.docHref} className="site-button site-button--primary">
            <BookOpen size={16} aria-hidden="true" />
            <span>{text.runnerOpenDoc}</span>
          </Link>
          {lab.standaloneHref ? (
            <Link to={lab.standaloneHref} className={styles.secondaryButton}>
              <ExternalLink size={16} aria-hidden="true" />
              <span>{text.runnerOpenStandalone}</span>
            </Link>
          ) : null}
        </div>
      </div>
    );
  }
}

function SimulationLaunchPanel({text}: {text: LabsMessages}) {
  return (
    <div className={styles.simPanel}>
      <div className={styles.simPanelHead}>
        <div className={styles.simPanelIcon} aria-hidden="true">
          <Gamepad2 size={28} />
        </div>
        <div>
          <h3>{text.simPanelTitle}</h3>
          <p>{text.simPanelSubtitle}</p>
        </div>
      </div>
      <p className={styles.simPanelHint}>{text.simPanelStatsHint}</p>
      <ul className={styles.simRobotGrid}>
        {SIM_ROBOT_SUMMARIES.map((robot) => (
          <li key={robot.id} className={styles.simRobotChip} style={{'--robot-accent': robot.accent} as React.CSSProperties}>
            <span className={styles.simRobotDot} aria-hidden="true" />
            <strong>{robot.name}</strong>
            <span className={styles.simRobotMeta}>
              {robot.height} · {robot.spec}
            </span>
          </li>
        ))}
      </ul>
      <div className={styles.simPanelActions}>
        <Link to={SIMULATION_ROUTE_HREF} className="site-button site-button--primary">
          <span>{text.simPanelLaunch}</span>
          <ArrowUpRight size={16} aria-hidden="true" />
        </Link>
        <Link to={QUADDLE_LESSON_HREF} className={styles.secondaryButton}>
          <span>{text.simPanelQuaddle}</span>
          <ArrowUpRight size={16} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

function MicroDuckTabbedLab({text}: {text: LabsMessages}) {
  const [tab, setTab] = useState<DuckTabId>('reward');
  const tabs: Array<{id: DuckTabId; label: string; Component: React.LazyExoticComponent<AnyComponent>}> = [
    {id: 'reward', label: text.duckTabReward, Component: MicroDuckRewardLab},
    {id: 'loop', label: text.duckTabLoop, Component: MicroDuckTrainingLoop},
    {id: 'gallery', label: text.duckTabGallery, Component: MicroDuckActionGallery},
  ];
  const current = tabs.find((item) => item.id === tab) ?? tabs[0];
  const ActiveComponent = current.Component;

  return (
    <div className={styles.duckTabsWrap}>
      <div className={styles.duckTabList} role="tablist" aria-label={text.duckTabLabel}>
        {tabs.map((item) => {
          const selected = item.id === tab;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={selected}
              className={clsx(styles.duckTab, selected && styles.duckTabActive)}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          );
        })}
      </div>
      <div className={styles.duckTabPanel} role="tabpanel">
        <ActiveComponent />
      </div>
    </div>
  );
}

interface LabRunnerProps {
  lab: LabMeta | null;
  explored: boolean;
  onToggleExplored: (id: LabId) => void;
  onClose: () => void;
  text: LabsMessages;
}

export function LabRunner({
  lab,
  explored,
  onToggleExplored,
  onClose,
  text,
}: LabRunnerProps): React.JSX.Element | null {
  const {i18n} = useDocusaurusContext();
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!lab) return undefined;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => {
      closeRef.current?.focus();
    }, 0);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
      const previous = previousFocusRef.current;
      if (previous && document.contains(previous)) {
        previous.focus();
      }
      previousFocusRef.current = null;
    };
  }, [lab, onClose]);

  if (!lab) return null;

  const meta = text.labs[lab.id];
  const needsZhFallback = lab.localeSupport === 'zh-ui' && i18n.currentLocale !== 'zh-Hans';
  const LazyComponent = LAZY_LABS[lab.id];

  const loadingFallback = (
    <div className={styles.runnerLoading} role="status" aria-live="polite">
      <Loader2 size={24} className={styles.spinner} aria-hidden="true" />
      <span>{text.runnerLoading}</span>
    </div>
  );

  const renderClientContent = () => {
    if (lab.id === 'simulation-lab') {
      return <SimulationLaunchPanel text={text} />;
    }
    const content =
      lab.id === 'microduck-lesson' ? (
        <MicroDuckTabbedLab text={text} />
      ) : LazyComponent ? (
        <LazyComponent />
      ) : null;

    const staged = lab.darkStage ? (
      <div className={clsx('playground-shell', styles.darkStage)}>{content}</div>
    ) : (
      content
    );

    if (needsZhFallback) {
      return <div lang="zh-Hans">{staged}</div>;
    }
    return staged;
  };

  return (
    <div
      className={styles.runnerBackdrop}
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className={styles.runnerDialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="labs-runner-title"
      >
        <div className={styles.runnerHeader}>
          <div className={styles.runnerHeading}>
            <div className={styles.runnerMetaRow}>
              <span className={styles.categoryChip} style={{'--chip-accent': lab.accent} as React.CSSProperties}>
                {text.categories[lab.category].label}
              </span>
              <span className={styles.metaChip}>
                {lab.localeSupport === 'trilingual' ? text.badgeTrilingual : text.badgeZhUi}
              </span>
              {explored ? (
                <span className={styles.exploredChip}>
                  <CheckCircle2 size={14} aria-hidden="true" />
                  <span>{text.runnerExploredBadge}</span>
                </span>
              ) : null}
            </div>
            <h2 id="labs-runner-title" className={styles.runnerTitle}>
              {meta.title}
            </h2>
            <p className={styles.runnerSubtitle}>{meta.tagline}</p>
          </div>

          <div className={styles.runnerHeaderActions}>
            <button
              type="button"
              className={clsx(styles.runnerActionBtn, explored && styles.runnerActionBtnActive)}
              onClick={() => onToggleExplored(lab.id)}
              aria-pressed={explored}
            >
              {explored ? <CheckCircle2 size={16} aria-hidden="true" /> : <Circle size={16} aria-hidden="true" />}
              <span>{explored ? text.cardMarkTodo : text.cardMarkDone}</span>
            </button>
            <button
              ref={closeRef}
              type="button"
              className={styles.runnerCloseBtn}
              onClick={onClose}
              aria-label={text.runnerClose}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
        </div>

        {needsZhFallback ? (
          <div className={styles.runnerNotice} role="note" lang={i18n.currentLocale}>
            <Languages size={16} aria-hidden="true" />
            <span>{text.runnerFallbackNotice}</span>
          </div>
        ) : null}

        <div className={styles.runnerBody}>
          <LabErrorBoundary lab={lab} text={text}>
            <BrowserOnly fallback={loadingFallback}>
              {() => <Suspense fallback={loadingFallback}>{renderClientContent()}</Suspense>}
            </BrowserOnly>
          </LabErrorBoundary>
        </div>

        <div className={styles.runnerFooter}>
          <span className={styles.runnerHint}>{text.runnerKeyboardHint}</span>
          <div className={styles.runnerFooterLinks}>
            <Link to={lab.docHref} className={styles.footerTextLink}>
              <BookOpen size={15} aria-hidden="true" />
              <span>{text.runnerOpenDoc}</span>
            </Link>
            {lab.standaloneHref ? (
              <Link to={lab.standaloneHref} className={styles.footerTextLink}>
                <ExternalLink size={15} aria-hidden="true" />
                <span>{text.runnerOpenStandalone}</span>
              </Link>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
