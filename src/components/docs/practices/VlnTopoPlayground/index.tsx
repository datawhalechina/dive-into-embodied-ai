import React, {useEffect, useId, useMemo, useState} from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  GitBranch,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  SkipBack,
  SkipForward,
  Sliders,
  X,
} from 'lucide-react';
import {vlnTopoPlaygroundText} from './messages';
import {
  SCENARIO_ORDER,
  STRATEGY_ORDER,
  canonicalPair,
  createPlannerConfig,
  edgeKey,
  getScenarios,
  runEpisode,
  runEpisodeWithTrace,
  type ManualEdgeOverride,
  type ScenarioId,
  type ScenarioSpec,
  type StopReason,
  type StrategyId,
} from './simulation';
import styles from './styles.module.css';

const SVG_W = 640;
const SVG_H = 340;
const PAD_X = 74;
const PAD_Y = 72;

const DEFAULT_WEIGHTS = {
  alpha: 1.0,
  beta: 0.08,
  gamma: 0.35,
  visitPenalty: 0.25,
  maxNodeVisits: 3,
};

function fmt(value: number, digits = 2): string {
  return value.toFixed(digits);
}

function defaultStepForScenario(scenario: ScenarioId, strategy: StrategyId): number {
  if (scenario === 'semantic_trap_antiloop' && strategy === 'visit_penalty') return 4;
  if (scenario === 'dead_end_and_cycle_guard' && strategy === 'visit_penalty') return 7;
  if (scenario === 'blocked_corridor_bypass') return 2;
  if (scenario === 'blocked_no_bypass' && strategy === 'visit_penalty') return 4;
  return 0;
}

function computeLayout(env: ScenarioSpec) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const n of env.nodes) {
    minX = Math.min(minX, n.x);
    maxX = Math.max(maxX, n.x);
    minY = Math.min(minY, n.y);
    maxY = Math.max(maxY, n.y);
  }
  const spanX = Math.max(maxX - minX, 1);
  const spanY = Math.max(maxY - minY, 0);
  const usableW = SVG_W - 2 * PAD_X;
  const usableH = SVG_H - 2 * PAD_Y;
  const midX = 0.5 * (minX + maxX);
  const midY = 0.5 * (minY + maxY);

  const scaleX = usableW / spanX;
  const scaleY = spanY > 0.01 ? usableH / spanY : scaleX;
  // Preserve isotropic Euclidean corridor proportions when 2D.
  const scale = spanY > 0.01 ? Math.min(scaleX, scaleY) : scaleX;

  const project = (wx: number, wy: number) => ({
    x: SVG_W * 0.5 + (wx - midX) * scale,
    y: spanY > 0.01 ? SVG_H * 0.5 - (wy - midY) * scale : SVG_H * 0.5,
  });

  const positions = new Map<string, {x: number; y: number}>();
  for (const n of env.nodes) {
    positions.set(n.nodeId, project(n.x, n.y));
  }
  return positions;
}

const LABEL_OFFSET_ABOVE = {dyId: -53, dySub: -39} as const;
const LABEL_OFFSET_BELOW = {dyId: 40, dySub: 53} as const;

/** Estimates badge pill width in SVG user units across CJK and Latin glyphs. */
function estimateSvgPillWidth(label: string): number {
  let textW = 0;
  for (const ch of label) {
    if (ch.charCodeAt(0) > 0x2e7f) {
      textW += 9.5;
    } else if (/[ilIjt.,:;'|!()[\]]/.test(ch)) {
      textW += 3.2;
    } else if (/[mMwW@%#]/.test(ch)) {
      textW += 7.8;
    } else if (/[A-Z]/.test(ch)) {
      textW += 6.6;
    } else if (/\s/.test(ch)) {
      textW += 3.0;
    } else {
      textW += 5.4;
    }
  }
  return Math.max(30, Math.ceil(textW + 10));
}

/** Places node IDs cleanly above/below to avoid horizontal edge collisions. */
function nodeLabelOffset(envName: ScenarioId, nodeId: string, y: number): {dyId: number; dySub: number} {
  if (envName === 'semantic_trap_antiloop') {
    // Alternate above/below for compact collinear layouts.
    if (nodeId === 'trap_a' || nodeId === 'corridor_east') {
      return {...LABEL_OFFSET_BELOW};
    }
    return {...LABEL_OFFSET_ABOVE};
  }
  if (envName === 'nominal' && nodeId === 'living') {
    return {...LABEL_OFFSET_ABOVE};
  }
  if (envName === 'blocked_no_bypass' && nodeId === 'lobby') {
    return {...LABEL_OFFSET_ABOVE};
  }
  if (envName === 'dead_end_and_cycle_guard' && nodeId === 'loop_a') {
    return {...LABEL_OFFSET_BELOW};
  }
  if (y < SVG_H * 0.34) {
    return {...LABEL_OFFSET_ABOVE};
  }
  return {...LABEL_OFFSET_BELOW};
}

function edgeLabelPos(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  envName: ScenarioId,
): {x: number; y: number} {
  const mx = 0.5 * (x1 + x2);
  const my = 0.5 * (y1 + y2);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  if (envName === 'semantic_trap_antiloop') {
    return {x: mx, y: my - 13};
  }
  // Vertical edge: place label cleanly to the left of the segment.
  if (Math.abs(dx) < 2) {
    return {x: mx - 24, y: my + 3};
  }
  // Offset perpendicular to segment away from center line clutter.
  let nx = -dy / len;
  let ny = dx / len;
  if (ny > 0) {
    nx = -nx;
    ny = -ny;
  }
  return {x: mx + nx * 15, y: my + ny * 15};
}

export default function VlnTopoPlayground(): React.JSX.Element {
  const t = vlnTopoPlaygroundText();
  const baseId = useId().replace(/:/g, '');
  const scenarios = useMemo(() => getScenarios(), []);

  const [scenarioId, setScenarioId] = useState<ScenarioId>('semantic_trap_antiloop');
  const [strategyId, setStrategyId] = useState<StrategyId>('visit_penalty');
  const [alpha, setAlpha] = useState<number>(DEFAULT_WEIGHTS.alpha);
  const [beta, setBeta] = useState<number>(DEFAULT_WEIGHTS.beta);
  const [gamma, setGamma] = useState<number>(DEFAULT_WEIGHTS.gamma);
  const [visitPenalty, setVisitPenalty] = useState<number>(DEFAULT_WEIGHTS.visitPenalty);
  const [maxNodeVisits, setMaxNodeVisits] = useState<number>(DEFAULT_WEIGHTS.maxNodeVisits);
  const [manualOverrides, setManualOverrides] = useState<ManualEdgeOverride[]>([]);
  const [showOracle, setShowOracle] = useState<boolean>(false);
  const [playing, setPlaying] = useState<boolean>(false);
  const [cursorStep, setCursorStep] = useState<number>(() =>
    defaultStepForScenario('semantic_trap_antiloop', 'visit_penalty'),
  );

  const env = scenarios[scenarioId];
  const cfg = useMemo(
    () =>
      createPlannerConfig(strategyId, {
        alpha,
        beta,
        gamma,
        visitPenalty,
        maxNodeVisits,
        maxSteps: env.defaultMaxSteps,
      }),
    [strategyId, alpha, beta, gamma, visitPenalty, maxNodeVisits, env.defaultMaxSteps],
  );

  const traced = useMemo(
    () => runEpisodeWithTrace(env, cfg, manualOverrides),
    [env, cfg, manualOverrides],
  );

  const compareRows = useMemo(
    () =>
      STRATEGY_ORDER.map(strat => {
        const stratCfg = createPlannerConfig(strat, {
          alpha,
          beta,
          gamma,
          visitPenalty,
          maxNodeVisits,
          maxSteps: env.defaultMaxSteps,
        });
        return runEpisode(env, stratCfg, manualOverrides);
      }),
    [env, alpha, beta, gamma, visitPenalty, maxNodeVisits, manualOverrides],
  );

  const maxIdx = Math.max(0, traced.snapshots.length - 1);
  const safeIdx = Math.min(Math.max(0, cursorStep), maxIdx);
  const snap = traced.snapshots[safeIdx];

  useEffect(() => {
    setCursorStep(prev => Math.min(prev, Math.max(0, traced.snapshots.length - 1)));
  }, [traced.snapshots.length]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setCursorStep(prev => {
        if (prev >= maxIdx) {
          setPlaying(false);
          return maxIdx;
        }
        return prev + 1;
      });
    }, 650);
    return () => window.clearInterval(timer);
  }, [playing, maxIdx]);

  const positions = useMemo(() => computeLayout(env), [env]);
  const qPillWidth = useMemo(
    () => estimateSvgPillWidth(t.svgQuarantineTag),
    [t.svgQuarantineTag],
  );

  const isCustomConfig =
    alpha !== DEFAULT_WEIGHTS.alpha ||
    beta !== DEFAULT_WEIGHTS.beta ||
    gamma !== DEFAULT_WEIGHTS.gamma ||
    visitPenalty !== DEFAULT_WEIGHTS.visitPenalty ||
    maxNodeVisits !== DEFAULT_WEIGHTS.maxNodeVisits ||
    manualOverrides.length > 0;

  const selectScenario = (next: ScenarioId) => {
    setPlaying(false);
    setScenarioId(next);
    setManualOverrides([]);
    setCursorStep(defaultStepForScenario(next, strategyId));
  };

  const selectStrategy = (next: StrategyId) => {
    setPlaying(false);
    setStrategyId(next);
    setCursorStep(defaultStepForScenario(scenarioId, next));
  };

  const handleReset = () => {
    setPlaying(false);
    setAlpha(DEFAULT_WEIGHTS.alpha);
    setBeta(DEFAULT_WEIGHTS.beta);
    setGamma(DEFAULT_WEIGHTS.gamma);
    setVisitPenalty(DEFAULT_WEIGHTS.visitPenalty);
    setMaxNodeVisits(DEFAULT_WEIGHTS.maxNodeVisits);
    setManualOverrides([]);
    setCursorStep(defaultStepForScenario(scenarioId, strategyId));
  };

  const handleTogglePlay = () => {
    if (!playing && safeIdx >= maxIdx) {
      setCursorStep(0);
    }
    setPlaying(prev => !prev);
  };

  const toggleObservedEdge = (u: string, v: string, currentlyBlocked: boolean) => {
    setPlaying(false);
    const [a, b] = canonicalPair(u, v);
    const key = edgeKey(a, b);
    const nextBlocked = !currentlyBlocked;
    // If episode already reached goal and user toggles an earlier edge, apply at t=0
    // (or earliest step where both endpoints exist? Simpler: t=0 if goal reached, else current step).
    let applyStep = snap.step;
    if (snap.isTerminal && snap.stopReasonAtStep === 'GOAL_REACHED') {
      const firstKnownIdx = traced.snapshots.findIndex(s =>
        s.edges.some(e => edgeKey(e.u, e.v) === key),
      );
      applyStep = firstKnownIdx >= 0 ? traced.snapshots[firstKnownIdx].step : 0;
    }

    setManualOverrides(prev => {
      const existingIdx = prev.findIndex(ov => edgeKey(ov.u, ov.v) === key);
      if (existingIdx >= 0) {
        // Removing an existing override restores the scenario's ground-truth rule cleanly.
        return prev.filter((_, idx) => idx !== existingIdx);
      }
      return [
        ...prev,
        {
          u: a,
          v: b,
          blocked: nextBlocked,
          applyAtStep: applyStep,
          reason: nextBlocked ? 'manual_obstacle' : 'manual_clear',
        },
      ];
    });
    if (snap.isTerminal && snap.stopReasonAtStep === 'GOAL_REACHED') {
      setCursorStep(applyStep);
    }
  };

  const removeOverride = (u: string, v: string) => {
    const key = edgeKey(u, v);
    setManualOverrides(prev => prev.filter(ov => edgeKey(ov.u, ov.v) !== key));
  };

  const edgeKeySetWalked = useMemo(() => {
    const set = new Set<string>();
    for (let i = 0; i < snap.trajectorySoFar.length - 1; i++) {
      set.add(edgeKey(snap.trajectorySoFar[i], snap.trajectorySoFar[i + 1]));
    }
    return set;
  }, [snap.trajectorySoFar]);

  const edgeKeySetPlanned = useMemo(() => {
    const set = new Set<string>();
    for (let i = 0; i < snap.plannedPath.length - 1; i++) {
      set.add(edgeKey(snap.plannedPath[i], snap.plannedPath[i + 1]));
    }
    return set;
  }, [snap.plannedPath]);

  const observedEdgeMap = useMemo(() => {
    const map = new Map<string, (typeof snap.edges)[number]>();
    for (const e of snap.edges) {
      map.set(edgeKey(e.u, e.v), e);
    }
    return map;
  }, [snap.edges]);

  const dynamicEventEdges = useMemo(() => {
    const set = new Set<string>();
    for (const ev of env.dynamicEvents) {
      set.add(edgeKey(ev.u, ev.v));
    }
    return set;
  }, [env.dynamicEvents]);

  const activeCycleNodes = useMemo(() => {
    const latestCycle = [...snap.guardEventsSoFar]
      .reverse()
      .find(ev => ev.status === 'CYCLE_DETECTED' && ev.step === snap.step);
    return new Set(latestCycle?.cycleNodes ?? []);
  }, [snap.guardEventsSoFar, snap.step]);

  const stopBadgeClass = (reason: StopReason) => {
    if (reason === 'GOAL_REACHED') return styles.badgeSuccess;
    if (reason === 'NO_VALIDATED_BYPASS' || reason === 'CYCLE_GUARD_STOP') {
      return styles.badgeWarn;
    }
    return styles.badgeDanger;
  };

  const stopBadgeIcon = (reason: StopReason) => {
    if (reason === 'GOAL_REACHED') return <CheckCircle2 size={15} aria-hidden="true" />;
    if (reason === 'NO_VALIDATED_BYPASS' || reason === 'CYCLE_GUARD_STOP') {
      return <ShieldAlert size={15} aria-hidden="true" />;
    }
    return <AlertOctagon size={15} aria-hidden="true" />;
  };

  const latestEventAtStep = useMemo(() => {
    return snap.guardEventsSoFar.filter(ev => ev.step === snap.step);
  }, [snap.guardEventsSoFar, snap.step]);

  const cycleEventHere = latestEventAtStep.find(ev => ev.status === 'CYCLE_DETECTED');
  const visitCapEventHere = latestEventAtStep.find(
    ev => ev.status === 'VISIT_CAP_EXCEEDED',
  );

  // Merge blocked-edge transitions and guard events into a single chronological log.
  const timelineItems = useMemo(() => {
    type Item =
      | {
          kind: 'edge';
          step: number;
          key: string;
          blocked: boolean;
          edgeText: string;
          reason: string;
        }
      | {
          kind: 'guard';
          step: number;
          key: string;
          status: string;
          detail: string;
          quarantinedNode?: string;
        };
    const items: Item[] = [];
    snap.blockedEventsSoFar.forEach((ev, idx) => {
      items.push({
        kind: 'edge',
        step: ev.step,
        key: `e-${idx}-${ev.step}-${ev.edge[0]}-${ev.edge[1]}`,
        blocked: ev.blocked,
        edgeText: `${ev.edge[0]} — ${ev.edge[1]}`,
        reason: ev.reason,
      });
    });
    snap.guardEventsSoFar.forEach((ev, idx) => {
      items.push({
        kind: 'guard',
        step: ev.step,
        key: `g-${idx}-${ev.step}-${ev.status}-${ev.quarantinedNode ?? ''}`,
        status: ev.status,
        detail: ev.detail,
        quarantinedNode: ev.quarantinedNode,
      });
    });
    items.sort((a, b) => a.step - b.step);
    return items;
  }, [snap.blockedEventsSoFar, snap.guardEventsSoFar]);

  const totalMoves = traced.result.moves;
  const optimalM = traced.result.optimalLengthM;
  const manualOverrideKeySet = new Set(manualOverrides.map(ov => edgeKey(ov.u, ov.v)));

  return (
    <figure className={styles.shell} aria-labelledby={`${baseId}-title`}>
      <figcaption className={styles.header}>
        <div>
          <p className={styles.eyebrow}>{t.eyebrow}</p>
          <h3 className={styles.title} id={`${baseId}-title`}>
            {t.title}
          </h3>
          <p className={styles.disclaimer}>{t.disclaimer}</p>
        </div>
        <div className={styles.headerStatus} data-markdown-exclude>
          <span
            className={`${styles.stateBadge} ${stopBadgeClass(traced.result.stopReason)}`}>
            {stopBadgeIcon(traced.result.stopReason)}
            {t.stopReasons[traced.result.stopReason]}
          </span>
        </div>
      </figcaption>

      <div className={styles.interactiveBody} data-markdown-exclude>
        {/* Scenario & Strategy Selector + Transport */}
        <section
          className={styles.presetSection}
          aria-label={t.controlsRegionLabel}>
          <div className={styles.presetTopRow}>
            <span className={styles.sectionLabel}>{t.scenariosLabel}</span>
            <div className={styles.transportActions}>
              <button
                type="button"
                className={`${styles.actionBtn} ${styles.actionPrimary}`}
                aria-pressed={playing}
                onClick={handleTogglePlay}>
                {playing ? (
                  <Pause size={15} aria-hidden="true" />
                ) : (
                  <Play size={15} aria-hidden="true" />
                )}
                {playing ? t.pause : t.play}
              </button>
              <button
                type="button"
                className={styles.actionBtn}
                disabled={safeIdx <= 0}
                onClick={() => {
                  setPlaying(false);
                  setCursorStep(prev => Math.max(0, prev - 1));
                }}>
                <SkipBack size={15} aria-hidden="true" />
                {t.stepBack}
              </button>
              <button
                type="button"
                className={styles.actionBtn}
                disabled={safeIdx >= maxIdx}
                onClick={() => {
                  setPlaying(false);
                  setCursorStep(prev => Math.min(maxIdx, prev + 1));
                }}>
                <SkipForward size={15} aria-hidden="true" />
                {t.stepForward}
              </button>
              <button
                type="button"
                className={styles.actionBtn}
                onClick={handleReset}>
                <RotateCcw size={15} aria-hidden="true" />
                {t.resetScenario}
              </button>
            </div>
          </div>

          <div
            className={styles.presetGrid}
            role="group"
            aria-label={t.scenariosLabel}>
            {SCENARIO_ORDER.map(id => (
              <button
                key={id}
                type="button"
                className={styles.presetBtn}
                aria-pressed={scenarioId === id}
                onClick={() => selectScenario(id)}>
                {t.scenarios[id]}
              </button>
            ))}
          </div>

          <span className={styles.sectionLabel}>{t.strategiesLabel}</span>
          <div
            className={styles.strategyRow}
            role="group"
            aria-label={t.strategiesLabel}>
            {STRATEGY_ORDER.map(strat => (
              <button
                key={strat}
                type="button"
                className={styles.presetBtn}
                aria-pressed={strategyId === strat}
                onClick={() => selectStrategy(strat)}>
                {t.strategies[strat]}
              </button>
            ))}
          </div>

          <p className={styles.presetHint}>{t.presetHints[scenarioId]}</p>

          {isCustomConfig && (
            <div
              className={`${styles.alertBanner} ${styles.alertInfo}`}
              role="status">
              <AlertTriangle size={15} aria-hidden="true" />
              <span>{t.customParamsBanner}</span>
            </div>
          )}
        </section>

        {/* Main 2-column Workspace */}
        <div className={styles.workspaceGrid}>
          {/* Left Controls */}
          <div className={styles.controlsCol}>
            <h4 className={styles.panelTitle}>
              <Sliders size={15} aria-hidden="true" />
              {t.paramsHeading}
            </h4>

            <div className={styles.sliderList}>
              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-alpha`}>{t.alphaLabel}</label>
                  <span className={styles.sliderValue}>{fmt(alpha, 2)}</span>
                </div>
                <input
                  id={`${baseId}-alpha`}
                  type="range"
                  min="0"
                  max="2"
                  step="0.05"
                  value={alpha}
                  onChange={e => setAlpha(Number.parseFloat(e.target.value))}
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-beta`}>{t.betaLabel}</label>
                  <span className={styles.sliderValue}>{fmt(beta, 2)}</span>
                </div>
                <input
                  id={`${baseId}-beta`}
                  type="range"
                  min="0"
                  max="0.4"
                  step="0.01"
                  value={beta}
                  onChange={e => setBeta(Number.parseFloat(e.target.value))}
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-gamma`}>{t.gammaLabel}</label>
                  <span className={styles.sliderValue}>{fmt(gamma, 2)}</span>
                </div>
                <input
                  id={`${baseId}-gamma`}
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={gamma}
                  onChange={e => setGamma(Number.parseFloat(e.target.value))}
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-lambda`}>{t.visitPenaltyLabel}</label>
                  <span
                    className={`${styles.sliderValue} ${strategyId === 'naive_no_penalty' ? styles.valWarn : ''}`}>
                    {strategyId === 'naive_no_penalty'
                      ? '0.00'
                      : fmt(visitPenalty, 2)}
                  </span>
                </div>
                <input
                  id={`${baseId}-lambda`}
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  disabled={strategyId === 'naive_no_penalty'}
                  value={strategyId === 'naive_no_penalty' ? 0 : visitPenalty}
                  onChange={e =>
                    setVisitPenalty(Number.parseFloat(e.target.value))
                  }
                />
                {strategyId === 'naive_no_penalty' && (
                  <p className={styles.fieldHint}>{t.visitPenaltyLockedHint}</p>
                )}
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-cap`}>{t.maxNodeVisitsLabel}</label>
                  <span className={styles.sliderValue}>{maxNodeVisits}</span>
                </div>
                <input
                  id={`${baseId}-cap`}
                  type="range"
                  min="1"
                  max="6"
                  step="1"
                  value={maxNodeVisits}
                  onChange={e =>
                    setMaxNodeVisits(Number.parseInt(e.target.value, 10))
                  }
                />
                {!cfg.enableGuard && (
                  <p className={styles.fieldHint}>{t.guardDisabledHint}</p>
                )}
              </div>
            </div>

            <div className={styles.toggleList}>
              <label className={styles.toggleRow} htmlFor={`${baseId}-oracle`}>
                <input
                  id={`${baseId}-oracle`}
                  type="checkbox"
                  checked={showOracle}
                  onChange={e => setShowOracle(e.target.checked)}
                />
                <span>{t.showOracleLabel}</span>
              </label>
            </div>

            <div className={styles.goalBox}>
              <span className={styles.goalBoxLabel}>{t.goalInstructionLabel}</span>
              <p className={styles.goalBoxText}>{t.goalInstructions[scenarioId]}</p>
            </div>

            <div className={styles.overrideBox}>
              <div className={styles.overrideHeader}>
                <span className={styles.overrideTitle}>
                  {t.manualOverridesHeading}
                </span>
                {manualOverrides.length > 0 && (
                  <button
                    type="button"
                    className={styles.linkBtn}
                    onClick={() => setManualOverrides([])}>
                    {t.clearOverrides}
                  </button>
                )}
              </div>
              {manualOverrides.length === 0 ? (
                <p className={styles.fieldHint}>{t.manualOverridesEmpty}</p>
              ) : (
                <ul className={styles.overrideList}>
                  {manualOverrides.map(ov => {
                    const edgeLabel = `${ov.u} — ${ov.v}`;
                    const statusText = (
                      ov.blocked ? t.overrideBlockedTag : t.overrideUnblockedTag
                    ).replace('{step}', String(ov.applyAtStep));
                    return (
                      <li key={edgeKey(ov.u, ov.v)} className={styles.overrideItem}>
                        <span>
                          {edgeLabel} · {statusText}
                        </span>
                        <button
                          type="button"
                          className={styles.overrideRemoveBtn}
                          aria-label={t.removeOverrideAria.replace(
                            '{edge}',
                            edgeLabel,
                          )}
                          onClick={() => removeOverride(ov.u, ov.v)}>
                          <X size={13} aria-hidden="true" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          {/* Right Visualization Surface */}
          <div className={styles.viewportCol}>
            {/* Step-level Alerts */}
            {(snap.blockChangedHere ||
              cycleEventHere ||
              visitCapEventHere ||
              (snap.isTerminal &&
                snap.stopReasonAtStep !== null &&
                snap.stopReasonAtStep !== 'GOAL_REACHED')) && (
              <div className={styles.alertStack} role="status" aria-live="polite">
                {snap.blockChangedHere && (
                  <div className={`${styles.alertBanner} ${styles.alertInfo}`}>
                    <AlertTriangle size={15} aria-hidden="true" />
                    <span>{t.alertBlockChanged}</span>
                  </div>
                )}
                {cycleEventHere && (
                  <div className={`${styles.alertBanner} ${styles.alertDanger}`}>
                    <AlertOctagon size={15} aria-hidden="true" />
                    <span>
                      {t.alertCycleDetected
                        .replace('{period}', String(cycleEventHere.period ?? '?'))
                        .replace(
                          '{nodes}',
                          cycleEventHere.cycleNodes.join(' → '),
                        )}
                      {cfg.enableGuard
                        ? t.alertCycleQuarantinedSuffix
                        : t.alertCycleLoggedSuffix}
                    </span>
                  </div>
                )}
                {visitCapEventHere && (
                  <div className={`${styles.alertBanner} ${styles.alertWarn}`}>
                    <AlertTriangle size={15} aria-hidden="true" />
                    <span>
                      {t.alertVisitCap
                        .replace('{node}', visitCapEventHere.nodeId ?? '')
                        .replace('{count}', String(visitCapEventHere.visitCount))}
                    </span>
                  </div>
                )}
                {snap.isTerminal &&
                  snap.stopReasonAtStep === 'NO_VALIDATED_BYPASS' && (
                    <div className={`${styles.alertBanner} ${styles.alertWarn}`}>
                      <ShieldAlert size={15} aria-hidden="true" />
                      <span>{t.alertHonestBypass}</span>
                    </div>
                  )}
                {snap.isTerminal &&
                  snap.stopReasonAtStep === 'CYCLE_GUARD_STOP' && (
                    <div className={`${styles.alertBanner} ${styles.alertWarn}`}>
                      <ShieldAlert size={15} aria-hidden="true" />
                      <span>{t.alertHonestCycle}</span>
                    </div>
                  )}
                {snap.isTerminal &&
                  snap.stopReasonAtStep === 'STEP_BUDGET_EXHAUSTED' && (
                    <div className={`${styles.alertBanner} ${styles.alertDanger}`}>
                      <AlertOctagon size={15} aria-hidden="true" />
                      <span>{t.alertBudgetExhausted}</span>
                    </div>
                  )}
              </div>
            )}

            {/* KPI Summary Cards */}
            <dl className={styles.kpiGrid}>
              <div className={styles.kpiCard}>
                <dt>{t.kpiStepLabel}</dt>
                <dd>
                  {snap.step} / {totalMoves}
                  <span className={styles.kpiSub}>
                    p_i = {fmt(snap.pathLengthM, 1)} m (Σ {fmt(traced.result.pathLengthM, 1)} m)
                  </span>
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiSplLabel}</dt>
                <dd
                  className={
                    traced.result.success
                      ? styles.valSafe
                      : traced.result.honestStop
                        ? styles.valWarn
                        : styles.valDanger
                  }>
                  {optimalM === null ? t.kpiUnreachable : `${fmt(optimalM, 1)} m`} ·{' '}
                  {fmt(traced.result.spl, 4)}
                  <span className={styles.kpiSub}>
                    S_i = {traced.result.success ? '1' : '0'}
                  </span>
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiReplansLabel}</dt>
                <dd>
                  {snap.replansSoFar} / {snap.blockedEdgesObserved}
                  <span className={styles.kpiSub}>
                    Σ replans = {traced.result.replans}
                  </span>
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiCyclesLabel}</dt>
                <dd
                  className={
                    snap.cyclesDetectedSoFar > 0 || snap.visitCapsTriggeredSoFar > 0
                      ? styles.valDanger
                      : ''
                  }>
                  {snap.cyclesDetectedSoFar} / {snap.visitCapsTriggeredSoFar}
                  <span className={styles.kpiSub}>
                    Σ cycles = {traced.result.cyclesDetected}
                  </span>
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiQuarantinedLabel}</dt>
                <dd>
                  {snap.quarantinedNodesSoFar.length > 0
                    ? snap.quarantinedNodesSoFar.join(', ')
                    : t.kpiNone}
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiHonestLabel}</dt>
                <dd
                  className={
                    traced.result.honestStop
                      ? styles.valWarn
                      : traced.result.claimedDone
                        ? styles.valSafe
                        : styles.valDanger
                  }>
                  {traced.result.honestStop ? t.yesLabel : t.noLabel} /{' '}
                  {String(traced.result.claimedDone)}
                </dd>
              </div>
            </dl>

            {/* Interactive Semantic Topology Graph SVG */}
            <div className={styles.chartBlock}>
              <div className={styles.chartHeader}>
                <h4 className={styles.panelTitle}>
                  <GitBranch size={15} aria-hidden="true" />
                  {t.mapHeading}
                </h4>
                <span className={styles.tagPill}>
                  {t.mapStepBadge
                    .replace('{step}', String(snap.step))
                    .replace('{total}', String(totalMoves))
                    .replace('{known}', String(Object.keys(snap.nodes).length))
                    .replace('{all}', String(env.nodes.length))}
                </span>
              </div>

              <div className={styles.svgFrame}>
                <svg
                  className={styles.mapSvg}
                  viewBox={`0 0 ${SVG_W} ${SVG_H}`}
                  role="group"
                  aria-label={t.mapAriaLabel}>
                  <defs>
                    <marker
                      id={`${baseId}-plan-arrow`}
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="5.5"
                      markerHeight="5.5"
                      orient="auto">
                      <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="var(--site-accent-green)" />
                    </marker>
                  </defs>

                  {/* Subtle architectural grid */}
                  {[80, 160, 240, 320, 400, 480, 560].map(gx => (
                    <line
                      key={`gx-${gx}`}
                      x1={gx}
                      y1={16}
                      x2={gx}
                      y2={SVG_H - 16}
                      className={styles.gridLine}
                    />
                  ))}
                  {[60, 120, 180, 240, 300].map(gy => (
                    <line
                      key={`gy-${gy}`}
                      x1={16}
                      y1={gy}
                      x2={SVG_W - 16}
                      y2={gy}
                      className={styles.gridLine}
                    />
                  ))}

                  {/* Layer 1: Unobserved ground-truth edge silhouettes */}
                  {env.edges.map(e => {
                    const key = edgeKey(e.u, e.v);
                    if (observedEdgeMap.has(key)) return null;
                    const p1 = positions.get(e.u)!;
                    const p2 = positions.get(e.v)!;
                    const lp = edgeLabelPos(p1.x, p1.y, p2.x, p2.y, env.name);
                    const hasPendingEvent = showOracle && dynamicEventEdges.has(key);
                    return (
                      <g key={`unk-e-${key}`}>
                        <line
                          x1={p1.x}
                          y1={p1.y}
                          x2={p2.x}
                          y2={p2.y}
                          className={
                            hasPendingEvent
                              ? styles.edgeOracleEvent
                              : styles.edgeUnknown
                          }
                        />
                        {hasPendingEvent && (
                          <text
                            x={lp.x}
                            y={lp.y}
                            textAnchor="middle"
                            className={styles.svgEdgeLabelAmber}>
                            {t.svgOracleEventTag}
                          </text>
                        )}
                      </g>
                    );
                  })}

                  {/* Layer 2: Observed interactive edges */}
                  {snap.edges.map(e => {
                    const key = edgeKey(e.u, e.v);
                    const p1 = positions.get(e.u)!;
                    const p2 = positions.get(e.v)!;
                    const mx = 0.5 * (p1.x + p2.x);
                    const my = 0.5 * (p1.y + p2.y);
                    const lp = edgeLabelPos(p1.x, p1.y, p2.x, p2.y, env.name);
                    const walked = edgeKeySetWalked.has(key);
                    const isManual = manualOverrideKeySet.has(key);
                    const statusLabel = e.blocked
                      ? t.edgeStatusBlocked
                      : t.edgeStatusOpen;
                    const ariaText = t.edgeToggleAria
                      .replace('{u}', e.u)
                      .replace('{v}', e.v)
                      .replace('{length}', fmt(e.lengthM, 1))
                      .replace('{status}', statusLabel);

                    return (
                      <g
                        key={`obs-e-${key}`}
                        className={styles.edgeHit}
                        role="button"
                        tabIndex={0}
                        aria-label={ariaText}
                        onClick={() => toggleObservedEdge(e.u, e.v, e.blocked)}
                        onKeyDown={ev => {
                          if (ev.key === 'Enter' || ev.key === ' ') {
                            ev.preventDefault();
                            toggleObservedEdge(e.u, e.v, e.blocked);
                          }
                        }}>
                        <line
                          x1={p1.x}
                          y1={p1.y}
                          x2={p2.x}
                          y2={p2.y}
                          className={styles.edgeFocusHalo}
                        />
                        {walked && !e.blocked && (
                          <line
                            x1={p1.x}
                            y1={p1.y}
                            x2={p2.x}
                            y2={p2.y}
                            className={styles.edgeWalked}
                          />
                        )}
                        <line
                          x1={p1.x}
                          y1={p1.y}
                          x2={p2.x}
                          y2={p2.y}
                          className={
                            e.blocked ? styles.edgeBlocked : styles.edgeOpen
                          }
                        />
                        {e.blocked && (
                          <g transform={`translate(${mx}, ${my})`}>
                            <circle r="10" className={styles.blockCrossBg} />
                            <line
                              x1="-4"
                              y1="-4"
                              x2="4"
                              y2="4"
                              className={styles.blockCrossLine}
                            />
                            <line
                              x1="4"
                              y1="-4"
                              x2="-4"
                              y2="4"
                              className={styles.blockCrossLine}
                            />
                          </g>
                        )}
                        <text
                          x={lp.x}
                          y={lp.y}
                          textAnchor="middle"
                          className={
                            e.blocked
                              ? styles.svgEdgeLabelDanger
                              : styles.svgEdgeLabel
                          }>
                          {fmt(e.lengthM, 1)}m
                          {e.blocked ? ` · ${t.svgBlockedTag}` : ''}
                          {isManual ? '*' : ''}
                        </text>
                        <line
                          x1={p1.x}
                          y1={p1.y}
                          x2={p2.x}
                          y2={p2.y}
                          className={styles.edgeHitArea}
                        />
                      </g>
                    );
                  })}

                  {/* Layer 3: Directed Dijkstra planned path overlay */}
                  {snap.plannedPath.length >= 2 &&
                    snap.plannedPath.slice(0, -1).map((u, idx) => {
                      const v = snap.plannedPath[idx + 1];
                      if (!edgeKeySetPlanned.has(edgeKey(u, v))) return null;
                      const p1 = positions.get(u)!;
                      const p2 = positions.get(v)!;
                      const dx = p2.x - p1.x;
                      const dy = p2.y - p1.y;
                      const len = Math.hypot(dx, dy) || 1;
                      const rStart = 24;
                      const rEnd = 28;
                      const sx = p1.x + (dx / len) * rStart;
                      const sy = p1.y + (dy / len) * rStart;
                      const ex = p2.x - (dx / len) * rEnd;
                      const ey = p2.y - (dy / len) * rEnd;
                      return (
                        <line
                          key={`plan-${idx}-${u}-${v}`}
                          x1={sx}
                          y1={sy}
                          x2={ex}
                          y2={ey}
                          pointerEvents="none"
                          className={styles.edgePlanned}
                          markerEnd={`url(#${baseId}-plan-arrow)`}
                        />
                      );
                    })}

                  {/* Layer 4: Nodes (unknown truth vs observed belief states) */}
                  {env.nodes.map(envNode => {
                    const pos = positions.get(envNode.nodeId)!;
                    const belief = snap.nodes[envNode.nodeId];
                    const {dyId, dySub} = nodeLabelOffset(
                      env.name,
                      envNode.nodeId,
                      pos.y,
                    );

                    if (!belief) {
                      return (
                        <g
                          key={`node-${envNode.nodeId}`}
                          transform={`translate(${pos.x}, ${pos.y})`}>
                          {showOracle && envNode.isGoal && (
                            <circle r="27" className={styles.nodeOracleGoalRing} />
                          )}
                          <circle r="20" className={styles.nodeUnknown} />
                          <text
                            y="4"
                            textAnchor="middle"
                            className={styles.svgNodeInnerMuted}>
                            ?
                          </text>
                          <text
                            y={dyId}
                            textAnchor="middle"
                            className={styles.svgNodeSub}>
                            {showOracle ? envNode.nodeId : t.svgUnknownTag}
                          </text>
                          {showOracle && envNode.isGoal && (
                            <text
                              y={dySub}
                              textAnchor="middle"
                              className={styles.svgEdgeLabelGreen}>
                              {t.svgOracleGoalTag}
                            </text>
                          )}
                        </g>
                      );
                    }

                    const isCurrent = snap.currentNode === envNode.nodeId;
                    const isVerifiedGoal = belief.goalVerified === true;
                    const circleClass = isVerifiedGoal
                      ? styles.nodeGoal
                      : !belief.visited
                        ? styles.nodeFrontier
                        : belief.visitCount === 1
                          ? styles.nodeVisit1
                          : belief.visitCount === 2
                            ? styles.nodeVisit2
                            : styles.nodeVisit3;

                    const innerTextClass = isVerifiedGoal
                      ? styles.svgNodeInnerGoal
                      : styles.svgNodeInner;

                    return (
                      <g
                        key={`node-${envNode.nodeId}`}
                        transform={`translate(${pos.x}, ${pos.y})`}>
                        {showOracle && envNode.isGoal && !isVerifiedGoal && (
                          <circle r="31" className={styles.nodeOracleGoalRing} />
                        )}
                        {belief.quarantined && (
                          <circle r="28" className={styles.nodeQuarantineRing} />
                        )}
                        {isCurrent && (
                          <circle r="25" className={styles.robotHalo} />
                        )}
                        <circle r="20" className={circleClass} />
                        <text
                          y="4"
                          textAnchor="middle"
                          className={innerTextClass}>
                          {isVerifiedGoal
                            ? 'GOAL'
                            : `n=${belief.visitCount}`}
                        </text>
                        {belief.quarantined && (
                          <g
                            transform={`translate(${isCurrent ? Math.max(14, -3 + qPillWidth / 2) : 14}, -22)`}>
                            <title>{t.legendQuarantined}</title>
                            <rect
                              x={-qPillWidth / 2}
                              y="-8"
                              width={qPillWidth}
                              height="15"
                              rx="7.5"
                              className={styles.qPillRect}
                            />
                            <text y="2.5" textAnchor="middle" className={styles.qPillText}>
                              {t.svgQuarantineTag}
                            </text>
                          </g>
                        )}
                        {isCurrent && (
                          <g transform="translate(-18, -22)">
                            <circle r="9" className={styles.robotBadge} />
                            <text y="3" textAnchor="middle" className={styles.robotBadgeText}>
                              R
                            </text>
                          </g>
                        )}
                        <text
                          y={dyId}
                          textAnchor="middle"
                          className={styles.svgNodeId}>
                          {envNode.nodeId}
                        </text>
                        <text
                          y={dySub}
                          textAnchor="middle"
                          className={styles.svgNodeSub}>
                          V={fmt(belief.semanticScore, 2)}
                          {belief.unknownHint > 0 && !belief.visited
                            ? ` · h=${fmt(belief.unknownHint, 1)}`
                            : ''}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Legend */}
              <div className={styles.legendRow}>
                <span>
                  <span className={`${styles.swatch} ${styles.swatchRobot}`} />
                  {t.legendRobot}
                </span>
                <span>
                  <span className={`${styles.swatch} ${styles.swatchFrontier}`} />
                  {t.legendFrontier}
                </span>
                <span>
                  <span className={`${styles.swatch} ${styles.swatchVisit1}`} />
                  {t.legendVisit1}
                </span>
                <span>
                  <span className={`${styles.swatch} ${styles.swatchVisit2}`} />
                  {t.legendVisit2}
                </span>
                <span>
                  <span className={`${styles.swatch} ${styles.swatchVisit3}`} />
                  {t.legendVisit3}
                </span>
                <span>
                  <span
                    className={`${styles.swatch} ${styles.swatchQuarantined}`}
                  />
                  {t.legendQuarantined}
                </span>
                <span>
                  <span className={`${styles.swatch} ${styles.swatchGoal}`} />
                  {t.legendGoal}
                </span>
                <span>
                  <span className={`${styles.swatch} ${styles.swatchUnknown}`} />
                  {t.legendUnknown}
                </span>
                <span>
                  <span
                    className={`${styles.swatchLine} ${styles.swatchPlanned}`}
                  />
                  {t.legendPlanned}
                </span>
                <span>
                  <span
                    className={`${styles.swatchLine} ${styles.swatchWalked}`}
                  />
                  {t.legendWalked}
                </span>
                <span>
                  <span
                    className={`${styles.swatchLine} ${styles.swatchBlocked}`}
                  />
                  {t.legendBlocked}
                </span>
              </div>

              {/* Accessible Edge Obstacle Buttons */}
              <div className={styles.edgeToggleBar}>
                <span className={styles.edgeToggleLabel}>
                  {t.edgeControlsLabel}
                </span>
                <div className={styles.edgeChipRow}>
                  {snap.edges.map(e => (
                    <button
                      key={`chip-${edgeKey(e.u, e.v)}`}
                      type="button"
                      className={`${styles.edgeChipBtn} ${e.blocked ? styles.edgeChipBlocked : ''}`}
                      aria-pressed={e.blocked}
                      onClick={() => toggleObservedEdge(e.u, e.v, e.blocked)}>
                      {e.u}—{e.v} ({e.blocked ? t.edgeStatusBlocked : t.edgeStatusOpen})
                    </button>
                  ))}
                </div>
              </div>

              {/* Timeline Scrubber & Trajectory */}
              <div className={styles.scrubberRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-scrub`}>{t.scrubberLabel}</label>
                  <span className={styles.sliderValue}>
                    t = {snap.step} / {totalMoves} · {snap.currentNode}
                  </span>
                </div>
                <input
                  id={`${baseId}-scrub`}
                  type="range"
                  min="0"
                  max={maxIdx}
                  step="1"
                  value={safeIdx}
                  onChange={e => {
                    setPlaying(false);
                    setCursorStep(Number.parseInt(e.target.value, 10));
                  }}
                />
                <div className={styles.trajBox}>
                  <span>{t.trajectoryLabel}:</span>
                  {snap.trajectorySoFar.map((nid, idx) => {
                    const isLast = idx === snap.trajectorySoFar.length - 1;
                    const inCycle =
                      activeCycleNodes.has(nid) &&
                      idx >= snap.trajectorySoFar.length - (cycleEventHere?.period ?? 0) * 2;
                    return (
                      <span
                        key={`tr-${idx}-${nid}`}
                        className={`${styles.trajChip} ${isLast ? styles.trajChipCurrent : inCycle ? styles.trajChipCycle : ''}`}>
                        {nid}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Lower Diagnostic Grid: Candidate Utility Breakdown + Guard Event Timeline */}
        <div className={styles.lowerGrid}>
          <div className={styles.subCard}>
            <h4 className={styles.panelTitle}>{t.candidatesHeading}</h4>
            {snap.candidates.length === 0 ? (
              <p className={styles.emptyNote}>{t.candidatesEmpty}</p>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.dataTable}>
                  <thead>
                    <tr>
                      <th>{t.colNode}</th>
                      <th>{t.colUtility}</th>
                      <th>{t.colSem}</th>
                      <th>{t.colGeo}</th>
                      <th>{t.colExp}</th>
                      <th>{t.colVisit}</th>
                      <th>{t.colPath}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {snap.candidates.map(c => {
                      const isChosen = c.nodeId === snap.selectedTarget;
                      return (
                        <tr
                          key={c.nodeId}
                          className={isChosen ? styles.rowSelected : ''}>
                          <td>
                            {c.nodeId}
                            {isChosen && (
                              <span
                                className={`${styles.miniTag} ${styles.miniTagSelected}`}>
                                {t.selectedTag}
                              </span>
                            )}
                            {c.visitCount > 0 && !isChosen && (
                              <span
                                className={`${styles.miniTag} ${styles.miniTagVisited}`}>
                                {t.visitedTag} n={c.visitCount}
                              </span>
                            )}
                          </td>
                          <td>{fmt(c.utility, 3)}</td>
                          <td>{fmt(c.vSem, 2)}</td>
                          <td>{fmt(c.cGeoM, 1)}</td>
                          <td>{fmt(c.iExp, 2)}</td>
                          <td>-{fmt(c.visitTerm, 2)}</td>
                          <td>{c.path.join(' → ')}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className={styles.subCard}>
            <h4 className={styles.panelTitle}>{t.eventsHeading}</h4>
            {timelineItems.length === 0 ? (
              <p className={styles.emptyNote}>{t.eventsEmpty}</p>
            ) : (
              <ul className={styles.eventList}>
                {timelineItems.map(item => {
                  if (item.kind === 'edge') {
                    return (
                      <li
                        key={item.key}
                        className={`${styles.eventItem} ${item.blocked ? styles.eventItemWarn : ''}`}>
                        <span className={styles.eventStepChip}>t={item.step}</span>
                        <strong>
                          {item.blocked ? t.eventBlocked : t.eventUnblocked}
                        </strong>{' '}
                        {item.edgeText}
                        {item.reason ? ` (${item.reason})` : ''}
                      </li>
                    );
                  }
                  const isDanger = item.status === 'CYCLE_DETECTED';
                  const isWarn =
                    item.status === 'VISIT_CAP_EXCEEDED' ||
                    item.status === 'NO_VALIDATED_BYPASS' ||
                    item.status === 'CYCLE_GUARD_STOP';
                  return (
                    <li
                      key={item.key}
                      className={`${styles.eventItem} ${isDanger ? styles.eventItemDanger : isWarn ? styles.eventItemWarn : ''}`}>
                      <span className={styles.eventStepChip}>t={item.step}</span>
                      <strong>{item.status}</strong>
                      {item.quarantinedNode
                        ? ` · ${t.eventQuarantined.replace('{node}', item.quarantinedNode)}`
                        : ''}
                      <div>{item.detail}</div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* Active Scenario 3-Strategy Comparison */}
        <div className={styles.subCard}>
          <h4 className={styles.panelTitle}>{t.compareHeading}</h4>
          <div className={styles.tableWrap}>
            <table className={styles.dataTable}>
              <thead>
                <tr>
                  <th>{t.colStrategy}</th>
                  <th>{t.colStopReason}</th>
                  <th>{t.colMoves}</th>
                  <th>{t.colPathRatio}</th>
                  <th>SPL</th>
                  <th>{t.colReplans}</th>
                  <th>{t.colCycles}</th>
                  <th>{t.colHonest}</th>
                </tr>
              </thead>
              <tbody>
                {compareRows.map(row => {
                  const active = row.strategy === strategyId;
                  return (
                    <tr
                      key={row.strategy}
                      tabIndex={0}
                      aria-current={active ? 'true' : undefined}
                      className={`${styles.rowClickable} ${active ? styles.rowSelected : ''}`}
                      onClick={() => selectStrategy(row.strategy)}
                      onKeyDown={ev => {
                        if (ev.key === 'Enter' || ev.key === ' ') {
                          ev.preventDefault();
                          selectStrategy(row.strategy);
                        }
                      }}>
                      <td>{row.strategy}</td>
                      <td>{t.stopReasons[row.stopReason]}</td>
                      <td>{row.moves}</td>
                      <td>
                        {fmt(row.pathLengthM, 1)} /{' '}
                        {row.optimalLengthM === null
                          ? '—'
                          : fmt(row.optimalLengthM, 1)}
                      </td>
                      <td>{fmt(row.spl, 4)}</td>
                      <td>{row.replans}</td>
                      <td>{row.cyclesDetected}</td>
                      <td>{row.honestStop ? t.yesLabel : t.noLabel}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </figure>
  );
}
