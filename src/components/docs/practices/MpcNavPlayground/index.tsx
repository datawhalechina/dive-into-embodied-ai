import React, {useEffect, useId, useMemo, useState} from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  Compass,
  Gauge,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Zap,
} from 'lucide-react';
import {mpcNavPlaygroundText} from './messages';
import {
  CONTROLLER_NAMES,
  EXPERIMENT_NAMES,
  STATUS_AVOIDING,
  STATUS_FAIL_CLOSED_INVALID_INPUT,
  STATUS_GOAL_REACHED,
  STATUS_SAFE_STOP_NO_CORRIDOR,
  STATUS_STALLED_LOCAL_MIN,
  clamp,
  computeWheelSpeeds,
  createPresetParams,
  getScenario,
  runEpisode,
  runFailClosedProbes,
  type ControllerName,
  type EpisodeResult,
  type EpisodeSummary,
  type ExperimentName,
  type NavStatus,
  type PlaygroundParams,
} from './simulation';
import styles from './styles.module.css';

// SVG #1: 2D Kinematic Planning Canvas geometry
const WS_W = 680;
const WS_H = 384;
const WS_PAD_L = 44;
const WS_PAD_R = 22;
const WS_PAD_T = 22;
const WS_PAD_B = 34;

// SVG #2: Actuator Limits & Slew-Rate Telemetry geometry
const G_W = 680;
const G_H = 204;
const G_LABEL_X = 14;
const G_TRACK_X = 180;
const G_TRACK_W = 376;
const G_VAL_X = 666;

type ProbeMode = 'none' | 'nan' | 'blanket';

/** Pure numeric formatter: NEVER appends units so i18n templates never double-print units. */
function fmtNum(v: number | null | undefined, digits = 3): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(digits);
}

function fmtSigned(v: number, digits = 2): string {
  if (!Number.isFinite(v)) return '—';
  return `${v >= 0 ? '+' : ''}${v.toFixed(digits)}`;
}

function fillTpl(tpl: string, vars: Record<string, string | number>): string {
  let out = tpl;
  for (const [key, val] of Object.entries(vars)) {
    out = out.split(`{${key}}`).join(String(val));
  }
  return out;
}

/** Estimates SVG pill badge width for 9px monospace labels across CJK (9.8px) and Latin (5.8px). */
function estimateSvgPillWidth(label: string): number {
  let w = 0;
  for (const ch of label) {
    const code = ch.charCodeAt(0);
    w += code > 0x2e7f ? 9.8 : 5.8;
  }
  return Math.max(46, Math.ceil(w + 16));
}

function clampPillCenterX(cx: number, pillW: number, minX: number, maxX: number): number {
  const half = pillW * 0.5;
  return clamp(cx, minX + half + 2, maxX - half - 2);
}

interface PillSpec {
  readonly id: string;
  readonly label: string;
  readonly rawX: number;
  readonly rawY: number;
  readonly w: number;
  readonly h: number;
  readonly bgCls: string;
  readonly textCls: string;
}

interface PlacedPill extends PillSpec {
  readonly x: number;
  readonly y: number;
}

/** Deterministic non-overlapping stagger keeping every SVG pill strictly inside plot bounds. */
function placePillsNonOverlapping(
  specs: readonly PillSpec[],
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
): PlacedPill[] {
  const placed: PlacedPill[] = [];
  const padGap = 4;
  for (const spec of specs) {
    const x = clampPillCenterX(spec.rawX, spec.w, minX, maxX);
    let y = clamp(spec.rawY, minY + spec.h * 0.5 + 2, maxY - spec.h * 0.5 - 2);
    for (let attempt = 0; attempt < 10; attempt++) {
      const hit = placed.find(p => {
        const dx = Math.abs(x - p.x);
        const dy = Math.abs(y - p.y);
        return dx < (spec.w + p.w) * 0.5 + padGap && dy < (spec.h + p.h) * 0.5 + padGap;
      });
      if (!hit) break;
      const pushUp = hit.y - (hit.h + spec.h) * 0.5 - padGap;
      const pushDown = hit.y + (hit.h + spec.h) * 0.5 + padGap;
      if (pushUp >= minY + spec.h * 0.5 + 2) {
        y = pushUp;
      } else if (pushDown <= maxY - spec.h * 0.5 - 2) {
        y = pushDown;
      } else {
        y = clamp(pushDown, minY + spec.h * 0.5 + 2, maxY - spec.h * 0.5 - 2);
        break;
      }
    }
    placed.push({...spec, x, y});
  }
  return placed;
}

function statusBadgeCls(status: NavStatus): string {
  switch (status) {
    case STATUS_GOAL_REACHED:
      return styles.badgeSuccess;
    case STATUS_AVOIDING:
    case STATUS_STALLED_LOCAL_MIN:
      return styles.badgeWarn;
    case STATUS_SAFE_STOP_NO_CORRIDOR:
    case STATUS_FAIL_CLOSED_INVALID_INPUT:
      return styles.badgeDanger;
    default:
      return styles.badgeInfo;
  }
}

interface WorldBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

function scenarioWorldBounds(scenarioName: ExperimentName): WorldBounds {
  switch (scenarioName) {
    case 'nominal_track':
      return {minX: -0.7, maxX: 8.6, minY: -1.65, maxY: 2.55};
    case 'dynamic_obstacle':
      return {minX: -0.7, maxX: 8.8, minY: -3.55, maxY: 3.15};
    case 'short_horizon_trap':
      return {minX: -0.7, maxX: 8.1, minY: -2.35, maxY: 2.35};
    case 'dead_end_stop':
      return {minX: -2.2, maxX: 6.2, minY: -2.25, maxY: 2.25};
  }
}

function defaultStepForPreset(scenarioName: ExperimentName, episode: EpisodeResult): number {
  if (scenarioName === 'short_horizon_trap' && episode.bimodalSteps.length > 0) {
    return episode.bimodalSteps[0];
  }
  if (scenarioName === 'dynamic_obstacle') {
    return Math.min(58, episode.summary.steps);
  }
  if (scenarioName === 'dead_end_stop') {
    return episode.summary.steps;
  }
  return Math.min(48, episode.summary.steps);
}

export default function MpcNavPlayground(): React.JSX.Element {
  const t = mpcNavPlaygroundText();
  const baseId = useId().replace(/:/g, '');

  const [params, setParams] = useState<PlaygroundParams>(() =>
    createPresetParams('short_horizon_trap'),
  );
  const [stepIdx, setStepIdx] = useState<number>(19);
  const [playing, setPlaying] = useState<boolean>(false);
  const [probeMode, setProbeMode] = useState<ProbeMode>('none');

  // Granular memoization keeps slider drags crisp (temperature only recomputes MPPI;
  // greedy overlay toggle recomputes nothing).
  const scenario = useMemo(
    () =>
      getScenario(params.scenario, {
        obstacleSpeed:
          params.scenario === 'dynamic_obstacle' ? params.obstacleSpeed : null,
      }),
    [params.scenario, params.obstacleSpeed],
  );

  const mppiEpisode = useMemo(
    () =>
      runEpisode(scenario, 'mppi', {
        seed: 42,
        horizon: params.horizon,
        temperature: params.temperature,
        captureViz: params.controller === 'mppi',
      }),
    [scenario, params.horizon, params.temperature, params.controller === 'mppi'],
  );

  const cemEpisode = useMemo(
    () =>
      runEpisode(scenario, 'cem', {
        seed: 42,
        horizon: params.horizon,
        temperature: 1.2,
        captureViz: params.controller === 'cem',
      }),
    [scenario, params.horizon, params.controller === 'cem'],
  );

  const greedyEpisode = useMemo(
    () =>
      runEpisode(scenario, 'greedy', {
        seed: 42,
        horizon: params.horizon,
        temperature: 1.2,
        captureViz: params.controller === 'greedy',
      }),
    [scenario, params.horizon, params.controller === 'greedy'],
  );

  const activeEpisode: EpisodeResult =
    params.controller === 'mppi'
      ? mppiEpisode
      : params.controller === 'cem'
        ? cemEpisode
        : greedyEpisode;

  const comparisonSummaries: Readonly<Record<ControllerName, EpisodeSummary>> = useMemo(
    () => ({
      mppi: mppiEpisode.summary,
      cem: cemEpisode.summary,
      greedy: greedyEpisode.summary,
    }),
    [mppiEpisode.summary, cemEpisode.summary, greedyEpisode.summary],
  );

  const failClosedProbes = useMemo(
    () => runFailClosedProbes(params.controller, params.horizon, scenario.limits),
    [params.controller, params.horizon, scenario.limits],
  );

  const maxStep = activeEpisode.summary.steps;
  const safeStepIdx = clamp(stepIdx, 0, maxStep);
  const activeRow = activeEpisode.trace[safeStepIdx];

  // For Step 0 preview, borrow Step 1's planViz (whose origin is state_0) so users see rollouts immediately.
  const displayPlanViz =
    activeRow.planViz ?? (safeStepIdx === 0 && activeEpisode.trace.length > 1
      ? activeEpisode.trace[1].planViz
      : null);

  // Locate step of minimum clearance for quick-jump inspection
  const minClearStep = useMemo(() => {
    let bestIdx = 0;
    let bestClr = Infinity;
    for (let i = 0; i < activeEpisode.trace.length; i++) {
      if (activeEpisode.trace[i].min_clearance_m < bestClr) {
        bestClr = activeEpisode.trace[i].min_clearance_m;
        bestIdx = i;
      }
    }
    return bestIdx;
  }, [activeEpisode.trace]);

  useEffect(() => {
    if (!playing) return;
    if (maxStep <= 0) {
      setPlaying(false);
      return;
    }
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const intervalMs = reducedMotion ? 180 : 85;
    const timer = window.setInterval(() => {
      setStepIdx(prev => {
        if (prev >= maxStep) {
          setPlaying(false);
          return maxStep;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [playing, maxStep]);

  const selectScenario = (nextScenario: ExperimentName) => {
    setPlaying(false);
    setProbeMode('none');
    const nextParams = createPresetParams(nextScenario);
    setParams(nextParams);
    const sc = getScenario(nextScenario, {
      obstacleSpeed: nextScenario === 'dynamic_obstacle' ? nextParams.obstacleSpeed : null,
    });
    const previewEp = runEpisode(sc, nextParams.controller, {
      seed: 42,
      horizon: nextParams.horizon,
      temperature: nextParams.temperature,
      captureViz: false,
    });
    setStepIdx(defaultStepForPreset(nextScenario, previewEp));
  };

  const applyQuickExperiment = (
    nextScenario: ExperimentName,
    patch: Partial<PlaygroundParams>,
    jumpEnd: boolean = false,
  ) => {
    setPlaying(false);
    setProbeMode('none');
    const base = createPresetParams(nextScenario);
    const nextParams: PlaygroundParams = {...base, ...patch};
    setParams(nextParams);
    const sc = getScenario(nextScenario, {
      obstacleSpeed: nextScenario === 'dynamic_obstacle' ? nextParams.obstacleSpeed : null,
    });
    const ep = runEpisode(sc, nextParams.controller, {
      seed: 42,
      horizon: nextParams.horizon,
      temperature: nextParams.temperature,
      captureViz: false,
    });
    setStepIdx(jumpEnd ? ep.summary.steps : defaultStepForPreset(nextScenario, ep));
  };

  const updateParam = <K extends keyof PlaygroundParams>(
    key: K,
    value: PlaygroundParams[K],
  ) => {
    setPlaying(false);
    setProbeMode('none');
    setParams(prev => ({...prev, [key]: value}));
  };

  const handleTogglePlay = () => {
    setProbeMode('none');
    if (!playing && safeStepIdx >= maxStep) {
      setStepIdx(0);
    }
    setPlaying(prev => !prev);
  };

  const effectiveStatus: NavStatus =
    probeMode === 'nan'
      ? failClosedProbes.nanInputStatus
      : probeMode === 'blanket'
        ? failClosedProbes.zeroCorridorStatus
        : activeRow.status;

  // =========================================================================
  // SVG #1: Isotropic 2D world-to-SVG projection
  // =========================================================================
  const bounds = scenarioWorldBounds(params.scenario);
  const availW = WS_W - WS_PAD_L - WS_PAD_R;
  const availH = WS_H - WS_PAD_T - WS_PAD_B;
  const worldW = bounds.maxX - bounds.minX;
  const worldH = bounds.maxY - bounds.minY;
  const wsScale = Math.min(availW / worldW, availH / worldH);
  const drawnW = worldW * wsScale;
  const drawnH = worldH * wsScale;
  const wsOffX = WS_PAD_L + (availW - drawnW) * 0.5;
  const wsOffY = WS_PAD_T + (availH - drawnH) * 0.5;

  const wx = (x: number) => wsOffX + (x - bounds.minX) * wsScale;
  const wy = (y: number) => wsOffY + (bounds.maxY - y) * wsScale;
  const wr = (r: number) => Math.max(1.5, r * wsScale);

  const toPoly = (pts: readonly (readonly [number, number])[]): string =>
    pts.map(p => `${wx(p[0]).toFixed(1)},${wy(p[1]).toFixed(1)}`).join(' ');

  const refPathStr = scenario.waypoints
    .map(wp => `${wx(wp.x).toFixed(1)},${wy(wp.y).toFixed(1)}`)
    .join(' ');

  const historyPtsStr = activeEpisode.trace
    .slice(0, safeStepIdx + 1)
    .map(row => `${wx(row.x).toFixed(1)},${wy(row.y).toFixed(1)}`)
    .join(' ');

  const greedyOverlayStr = useMemo(
    () =>
      greedyEpisode.trace
        .map(row => `${wx(row.x).toFixed(1)},${wy(row.y).toFixed(1)}`)
        .join(' '),
    [greedyEpisode.trace, bounds, wsScale, wsOffX, wsOffY],
  );

  // Axis ticks
  const xTicks: number[] = [];
  for (let v = Math.ceil(bounds.minX); v <= Math.floor(bounds.maxX); v += 1) {
    xTicks.push(v);
  }
  const yTicks: number[] = [];
  for (let v = Math.ceil(bounds.minY); v <= Math.floor(bounds.maxY); v += 1) {
    yTicks.push(v);
  }

  // Clamped non-overlapping SVG pills inside 2D canvas
  const wsPills = useMemo(() => {
    const specs: PillSpec[] = [
      {
        id: 'start',
        label: t.pillStart,
        rawX: wx(scenario.start.x),
        rawY: wy(scenario.start.y) + 22,
        w: estimateSvgPillWidth(t.pillStart),
        h: 17,
        bgCls: styles.pillBgNeutral,
        textCls: styles.pillTextNeutral,
      },
      {
        id: 'goal',
        label: t.pillGoal,
        rawX: wx(scenario.goal[0]),
        rawY: wy(scenario.goal[1]) - wr(scenario.goalTolerance) - 13,
        w: estimateSvgPillWidth(t.pillGoal),
        h: 17,
        bgCls: styles.pillBgSuccess,
        textCls: styles.pillTextSuccess,
      },
    ];

    if (activeRow.bimodal_fallback && displayPlanViz?.blendedTrajectory) {
      const bPts = displayPlanViz.blendedTrajectory;
      const midPt = bPts[Math.min(bPts.length - 1, Math.floor(bPts.length * 0.55))];
      specs.push({
        id: 'bimodal',
        label: t.pillBimodal,
        rawX: wx(midPt[0]),
        rawY: wy(midPt[1]) - 22,
        w: estimateSvgPillWidth(t.pillBimodal),
        h: 17,
        bgCls: styles.pillBgWarn,
        textCls: styles.pillTextWarn,
      });
    }

    if (
      params.scenario === 'dynamic_obstacle' &&
      displayPlanViz &&
      displayPlanViz.dynamicEnvelopes.length > 0
    ) {
      const env = displayPlanViz.dynamicEnvelopes[0];
      const tip = env.centers[env.centers.length - 1];
      if (tip) {
        specs.push({
          id: 'dyn-pred',
          label: t.pillDynPred,
          rawX: wx(tip[0]) + 42,
          rawY: wy(tip[1]) - 14,
          w: estimateSvgPillWidth(t.pillDynPred),
          h: 17,
          bgCls: styles.pillBgInfo,
          textCls: styles.pillTextInfo,
        });
      }
    }

    if (activeRow.status === STATUS_SAFE_STOP_NO_CORRIDOR) {
      specs.push({
        id: 'safe-stop',
        label: t.pillSafeStop,
        rawX: wx(activeRow.x),
        rawY: wy(activeRow.y) - wr(scenario.limits.robotRadius) - 16,
        w: estimateSvgPillWidth(t.pillSafeStop),
        h: 17,
        bgCls: styles.pillBgDanger,
        textCls: styles.pillTextDanger,
      });
    } else if (activeRow.status === STATUS_STALLED_LOCAL_MIN) {
      specs.push({
        id: 'stalled',
        label: t.pillStalled,
        rawX: wx(activeRow.x),
        rawY: wy(activeRow.y) - wr(scenario.limits.robotRadius) - 16,
        w: estimateSvgPillWidth(t.pillStalled),
        h: 17,
        bgCls: styles.pillBgWarn,
        textCls: styles.pillTextWarn,
      });
    }

    return placePillsNonOverlapping(
      specs,
      wsOffX,
      wsOffX + drawnW,
      wsOffY,
      wsOffY + drawnH,
    );
  }, [scenario, activeRow, displayPlanViz, params.scenario, wsOffX, wsOffY, drawnW, drawnH, t]);

  // =========================================================================
  // SVG #2: Actuator Limits & Slew Window Gauge computations
  // =========================================================================
  const lim = scenario.limits;
  const dvMax = lim.aLinMax * lim.dt;
  const dwMax = lim.aAngMax * lim.dt;

  const gaugeV =
    probeMode === 'nan'
      ? failClosedProbes.nanInputControl.v
      : probeMode === 'blanket'
        ? failClosedProbes.zeroCorridorControl.v
        : activeRow.v;
  const gaugeW =
    probeMode === 'nan'
      ? failClosedProbes.nanInputControl.omega
      : probeMode === 'blanket'
        ? failClosedProbes.zeroCorridorControl.omega
        : activeRow.omega;
  const gaugePrevV =
    probeMode === 'blanket'
      ? failClosedProbes.zeroCorridorFromV
      : probeMode === 'nan'
        ? 0.0
        : activeRow.prev_v;
  const gaugePrevW =
    probeMode === 'blanket'
      ? failClosedProbes.zeroCorridorFromOmega
      : probeMode === 'nan'
        ? 0.0
        : activeRow.prev_omega;

  const [gaugeVLeft, gaugeVRight] = computeWheelSpeeds(
    {v: gaugeV, omega: gaugeW},
    lim.wheelbase,
  );

  const slewVLo = clamp(gaugePrevV - dvMax, lim.vMin, lim.vMax);
  const slewVHi = clamp(gaugePrevV + dvMax, lim.vMin, lim.vMax);
  const slewWLo = clamp(gaugePrevW - dwMax, -lim.omegaMax, lim.omegaMax);
  const slewWHi = clamp(gaugePrevW + dwMax, -lim.omegaMax, lim.omegaMax);

  const mapV = (val: number) =>
    G_TRACK_X + clamp((val - lim.vMin) / (lim.vMax - lim.vMin), 0, 1) * G_TRACK_W;
  const mapW = (val: number) =>
    G_TRACK_X + clamp((val + lim.omegaMax) / (2 * lim.omegaMax), 0, 1) * G_TRACK_W;

  const aLinNow =
    probeMode === 'blanket'
      ? (gaugeV - gaugePrevV) / lim.dt
      : probeMode === 'nan'
        ? 0.0
        : activeRow.a_lin;
  const aAngNow =
    probeMode === 'blanket'
      ? (gaugeW - gaugePrevW) / lim.dt
      : probeMode === 'nan'
        ? 0.0
        : activeRow.a_ang;

  const linAccPct = clamp((Math.abs(aLinNow) / lim.aLinMax) * 100, 0, 100);
  const angAccPct = clamp((Math.abs(aAngNow) / lim.aAngMax) * 100, 0, 100);

  // Robot pose in SVG coordinates
  const robCx = wx(activeRow.x);
  const robCy = wy(activeRow.y);
  const robRadPx = wr(lim.robotRadius);
  const robDegSvg = (-activeRow.theta * 180) / Math.PI;

  const clearToneCls =
    activeRow.min_clearance_m <= 0
      ? styles.valDanger
      : activeRow.min_clearance_m < scenario.safetyMargin
        ? styles.valWarn
        : styles.valSafe;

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

        <div className={styles.headerBadges} data-markdown-exclude>
          <span
            className={`${styles.stateBadge} ${statusBadgeCls(effectiveStatus)}`}
            role="status"
            aria-live="polite">
            {effectiveStatus === STATUS_GOAL_REACHED ? (
              <ShieldCheck size={14} aria-hidden="true" />
            ) : effectiveStatus === STATUS_SAFE_STOP_NO_CORRIDOR ||
              effectiveStatus === STATUS_FAIL_CLOSED_INVALID_INPUT ? (
              <AlertOctagon size={14} aria-hidden="true" />
            ) : effectiveStatus === STATUS_AVOIDING ||
              effectiveStatus === STATUS_STALLED_LOCAL_MIN ? (
              <AlertTriangle size={14} aria-hidden="true" />
            ) : (
              <Activity size={14} aria-hidden="true" />
            )}
            {t.statusBadges[effectiveStatus]}
          </span>

          {(activeRow.bimodal_fallback || activeEpisode.summary.bimodal_fallbacks > 0) && (
            <span
              className={`${styles.stateBadge} ${
                activeRow.bimodal_fallback ? styles.badgeWarn : styles.badgeInfo
              }`}>
              <Sparkles size={13} aria-hidden="true" />
              {activeRow.bimodal_fallback
                ? t.badgeBimodalActive
                : fillTpl(t.badgeBimodalCountFmt, {
                    count: activeEpisode.summary.bimodal_fallbacks,
                  })}
            </span>
          )}

          <span
            className={`${styles.stateBadge} ${
              activeEpisode.summary.limits_ok ? styles.badgeSuccess : styles.badgeDanger
            }`}>
            <ShieldCheck size={13} aria-hidden="true" />
            {activeEpisode.summary.limits_ok ? t.badgeLimitsOk : t.badgeLimitsViolated}
          </span>
        </div>
      </figcaption>

      <div className={styles.interactiveBody} data-markdown-exclude>
        {/* Scenario presets */}
        <section className={styles.presetSection} aria-label={t.controlsRegionLabel}>
          <div className={styles.presetTopRow}>
            <span className={styles.sectionLabel}>{t.presetsLabel}</span>
            <button
              type="button"
              className={styles.actionBtn}
              onClick={() => selectScenario(params.scenario)}>
              <RotateCcw size={14} aria-hidden="true" />
              {t.resetPreset}
            </button>
          </div>
          <div className={styles.presetGrid} role="group" aria-label={t.presetsLabel}>
            {EXPERIMENT_NAMES.map(expName => (
              <button
                key={expName}
                type="button"
                className={styles.presetBtn}
                aria-pressed={params.scenario === expName}
                onClick={() => selectScenario(expName)}>
                {t.presets[expName]}
              </button>
            ))}
          </div>
          <p className={styles.presetHint}>{t.presetHints[params.scenario]}</p>
        </section>

        {/* Active fail-closed safety probe banner */}
        {probeMode !== 'none' && (
          <div className={styles.probeBanner} role="alert">
            <span className={styles.probeBannerText}>
              <ShieldAlert size={16} aria-hidden="true" />
              {probeMode === 'nan'
                ? fillTpl(t.probeNanBanner, {
                    v: fmtNum(failClosedProbes.nanInputControl.v, 2),
                    w: fmtNum(failClosedProbes.nanInputControl.omega, 2),
                  })
                : fillTpl(t.probeBlanketBanner, {
                    v0: fmtNum(failClosedProbes.zeroCorridorFromV, 2),
                    w0: fmtNum(failClosedProbes.zeroCorridorFromOmega, 2),
                    v1: fmtNum(failClosedProbes.zeroCorridorControl.v, 2),
                    w1: fmtNum(failClosedProbes.zeroCorridorControl.omega, 2),
                  })}
            </span>
            <button
              type="button"
              className={styles.actionBtn}
              onClick={() => setProbeMode('none')}>
              {t.probeClearBtn}
            </button>
          </div>
        )}

        {/* Transport & Timeline Scrubber */}
        <div className={styles.transportBar}>
          <div className={styles.transportActions}>
            <button
              type="button"
              className={`${styles.actionBtn} ${styles.actionPrimary}`}
              onClick={handleTogglePlay}>
              {playing ? (
                <Pause size={15} aria-hidden="true" />
              ) : (
                <Play size={15} aria-hidden="true" />
              )}
              {playing ? t.pauseLabel : t.playLabel}
            </button>
            <button
              type="button"
              className={styles.actionBtn}
              disabled={safeStepIdx <= 0}
              onClick={() => {
                setPlaying(false);
                setProbeMode('none');
                setStepIdx(prev => Math.max(0, prev - 1));
              }}>
              <SkipBack size={14} aria-hidden="true" />
              {t.stepBackLabel}
            </button>
            <button
              type="button"
              className={styles.actionBtn}
              disabled={safeStepIdx >= maxStep}
              onClick={() => {
                setPlaying(false);
                setProbeMode('none');
                setStepIdx(prev => Math.min(maxStep, prev + 1));
              }}>
              <SkipForward size={14} aria-hidden="true" />
              {t.stepForwardLabel}
            </button>
          </div>

          <div className={styles.scrubWrap}>
            <label htmlFor={`${baseId}-timeline`}>{t.timelineLabel}</label>
            <input
              id={`${baseId}-timeline`}
              type="range"
              min={0}
              max={maxStep}
              step={1}
              value={safeStepIdx}
              onChange={e => {
                setPlaying(false);
                setProbeMode('none');
                setStepIdx(Number(e.target.value));
              }}
            />
            <span className={styles.scrubReadout}>
              {fillTpl(t.timelineReadoutFmt, {
                step: safeStepIdx,
                total: maxStep,
                t: fmtNum(activeRow.t_s, 1),
              })}
            </span>
          </div>

          <div className={styles.jumpRow}>
            {activeEpisode.bimodalSteps.length > 0 && (
              <button
                type="button"
                className={`${styles.actionBtn} ${styles.actionWarn}`}
                onClick={() => {
                  setPlaying(false);
                  setProbeMode('none');
                  setStepIdx(activeEpisode.bimodalSteps[0]);
                }}>
                <Sparkles size={13} aria-hidden="true" />
                {fillTpl(t.jumpBimodalFmt, {step: activeEpisode.bimodalSteps[0]})}
              </button>
            )}
            <button
              type="button"
              className={styles.actionBtn}
              onClick={() => {
                setPlaying(false);
                setProbeMode('none');
                setStepIdx(minClearStep);
              }}>
              {fillTpl(t.jumpMinClearFmt, {step: minClearStep})}
            </button>
            <button
              type="button"
              className={styles.actionBtn}
              onClick={() => {
                setPlaying(false);
                setProbeMode('none');
                setStepIdx(maxStep);
              }}>
              {t.jumpEndLabel}
            </button>
            <button
              type="button"
              className={`${styles.actionBtn} ${
                probeMode === 'nan' ? styles.actionDanger : ''
              }`}
              aria-pressed={probeMode === 'nan'}
              onClick={() => {
                setPlaying(false);
                setProbeMode(prev => (prev === 'nan' ? 'none' : 'nan'));
              }}>
              <Zap size={13} aria-hidden="true" />
              {t.probeNanBtn}
            </button>
            <button
              type="button"
              className={`${styles.actionBtn} ${
                probeMode === 'blanket' ? styles.actionDanger : ''
              }`}
              aria-pressed={probeMode === 'blanket'}
              onClick={() => {
                setPlaying(false);
                setProbeMode(prev => (prev === 'blanket' ? 'none' : 'blanket'));
              }}>
              <ShieldAlert size={13} aria-hidden="true" />
              {t.probeBlanketBtn}
            </button>
          </div>
        </div>

        {/* Main 2-column Workspace: Controls + Dual SVG Visualizers */}
        <div className={styles.workspaceGrid}>
          {/* Left: Controllers & Hyperparameter Sliders */}
          <div className={styles.controlsCol}>
            <h4 className={styles.panelTitle}>
              <Sliders size={15} aria-hidden="true" />
              {t.paramsTitle}
            </h4>

            <div className={styles.controlGroup}>
              <span className={styles.miniLabel}>{t.controllersLabel}</span>
              <div className={styles.ctrlGrid} role="group" aria-label={t.controllersLabel}>
                {CONTROLLER_NAMES.map(ctrlName => (
                  <button
                    key={ctrlName}
                    type="button"
                    className={styles.segBtn}
                    aria-pressed={params.controller === ctrlName}
                    onClick={() => updateParam('controller', ctrlName)}>
                    {t.controllers[ctrlName]}
                  </button>
                ))}
              </div>
              <label className={styles.toggleRow}>
                <input
                  type="checkbox"
                  checked={params.showGreedyOverlay}
                  onChange={e => updateParam('showGreedyOverlay', e.target.checked)}
                />
                <span>{t.overlayGreedyLabel}</span>
              </label>
            </div>

            <div className={styles.sliderList}>
              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-horizon`}>
                    {fillTpl(t.horizonLabel, {
                      sec: fmtNum(params.horizon * lim.dt, 1),
                    })}
                  </label>
                  <span className={styles.sliderValue}>
                    {fillTpl(t.horizonValueFmt, {h: params.horizon})}
                  </span>
                </div>
                <input
                  id={`${baseId}-horizon`}
                  type="range"
                  min={4}
                  max={32}
                  step={1}
                  value={params.horizon}
                  onChange={e => updateParam('horizon', Number(e.target.value))}
                />
                {params.controller === 'greedy' && (
                  <p className={styles.fieldHint}>
                    {fillTpl(t.horizonGreedyNote, {eff: Math.min(params.horizon, 4)})}
                  </p>
                )}
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-temp`}>{t.temperatureLabel}</label>
                  <span className={styles.sliderValue}>
                    {fillTpl(t.temperatureValueFmt, {val: fmtNum(params.temperature, 2)})}
                  </span>
                </div>
                <input
                  id={`${baseId}-temp`}
                  type="range"
                  min={0.15}
                  max={20.0}
                  step={0.05}
                  value={params.temperature}
                  onChange={e => updateParam('temperature', Number(e.target.value))}
                />
                {params.controller !== 'mppi' && (
                  <p className={styles.fieldHint}>
                    {fillTpl(t.temperatureInactiveHint, {
                      ctrl: t.controllers[params.controller],
                    })}
                  </p>
                )}
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-obsspd`}>{t.obsSpeedLabel}</label>
                  <span className={styles.sliderValue}>
                    {fillTpl(t.obsSpeedValueFmt, {
                      val: fmtNum(
                        params.scenario === 'dynamic_obstacle' ? params.obstacleSpeed : 0,
                        2,
                      ),
                    })}
                  </span>
                </div>
                <input
                  id={`${baseId}-obsspd`}
                  type="range"
                  min={0.0}
                  max={0.5}
                  step={0.01}
                  disabled={params.scenario !== 'dynamic_obstacle'}
                  value={params.obstacleSpeed}
                  onChange={e => updateParam('obstacleSpeed', Number(e.target.value))}
                />
                {params.scenario !== 'dynamic_obstacle' && (
                  <p className={styles.fieldHint}>{t.obsSpeedStaticHint}</p>
                )}
              </div>
            </div>

            <div className={styles.controlGroup}>
              <span className={styles.miniLabel}>{t.quickAblationsLabel}</span>
              <div className={styles.quickGrid}>
                <button
                  type="button"
                  className={styles.quickChip}
                  onClick={() =>
                    applyQuickExperiment('short_horizon_trap', {controller: 'mppi', horizon: 14}, true)
                  }>
                  {t.quickTrapShort}
                </button>
                <button
                  type="button"
                  className={styles.quickChip}
                  onClick={() =>
                    applyQuickExperiment('short_horizon_trap', {controller: 'mppi', horizon: 28}, false)
                  }>
                  {t.quickTrapLong}
                </button>
                <button
                  type="button"
                  className={styles.quickChip}
                  onClick={() =>
                    applyQuickExperiment('nominal_track', {controller: 'mppi', temperature: 0.15}, false)
                  }>
                  {t.quickTempLow}
                </button>
                <button
                  type="button"
                  className={styles.quickChip}
                  onClick={() =>
                    applyQuickExperiment('nominal_track', {controller: 'mppi', temperature: 5.0}, false)
                  }>
                  {t.quickTempSweet}
                </button>
                <button
                  type="button"
                  className={styles.quickChip}
                  onClick={() =>
                    applyQuickExperiment('dynamic_obstacle', {controller: 'mppi', obstacleSpeed: 0.0}, false)
                  }>
                  {t.quickDynZero}
                </button>
                <button
                  type="button"
                  className={styles.quickChip}
                  onClick={() =>
                    applyQuickExperiment('dynamic_obstacle', {controller: 'mppi', obstacleSpeed: 0.32}, false)
                  }>
                  {t.quickDynCross}
                </button>
              </div>
            </div>
          </div>

          {/* Right: Dual <svg role="group"> Stage */}
          <div className={styles.viewportCol}>
            {/* SVG #1: 2D Kinematic Planning Canvas */}
            <div className={styles.chartBlock}>
              <div className={styles.chartHeader}>
                <h4 className={styles.panelTitle}>
                  <Compass size={15} aria-hidden="true" />
                  {t.canvasTitle}
                </h4>
                <span className={styles.tagPill}>
                  {fillTpl(t.canvasStepTagFmt, {
                    h: activeEpisode.summary.horizon,
                    feas: activeRow.feasible_count,
                    total: activeRow.total_samples,
                  })}
                </span>
              </div>

              <div className={styles.svgFrame}>
                <svg
                  className={styles.sceneSvg}
                  viewBox={`0 0 ${WS_W} ${WS_H}`}
                  role="group"
                  aria-label={t.canvasAriaLabel}>
                  <rect
                    x={wsOffX}
                    y={wsOffY}
                    width={drawnW}
                    height={drawnH}
                    className={styles.plotBg}
                  />

                  {/* Metric coordinate grid */}
                  {xTicks.map(xv => {
                    const px = wx(xv);
                    return (
                      <g key={`xg-${xv}`}>
                        <line
                          x1={px}
                          y1={wsOffY}
                          x2={px}
                          y2={wsOffY + drawnH}
                          className={styles.gridLine}
                        />
                        <text
                          x={px}
                          y={wsOffY + drawnH + 14}
                          textAnchor="middle"
                          className={styles.axisLabel}>
                          {xv}
                        </text>
                      </g>
                    );
                  })}
                  {yTicks.map(yv => {
                    const py = wy(yv);
                    return (
                      <g key={`yg-${yv}`}>
                        <line
                          x1={wsOffX}
                          y1={py}
                          x2={wsOffX + drawnW}
                          y2={py}
                          className={styles.gridLine}
                        />
                        <text
                          x={wsOffX - 7}
                          y={py + 3}
                          textAnchor="end"
                          className={styles.axisLabel}>
                          {yv}
                        </text>
                      </g>
                    );
                  })}

                  <text
                    x={wsOffX + drawnW}
                    y={WS_H - 4}
                    textAnchor="end"
                    className={styles.axisLabel}>
                    x [m]
                  </text>
                  <text
                    x={wsOffX}
                    y={wsOffY - 7}
                    textAnchor="start"
                    className={styles.axisLabel}>
                    y [m]
                  </text>

                  {/* Dynamic obstacle future 1..H prediction envelope */}
                  {displayPlanViz?.dynamicEnvelopes.map(env => (
                    <g key={`env-${env.id}`}>
                      {env.centers.length > 1 && (
                        <polyline
                          points={env.centers
                            .map(c => `${wx(c[0]).toFixed(1)},${wy(c[1]).toFixed(1)}`)
                            .join(' ')}
                          className={styles.dynEnvTrack}
                        />
                      )}
                      {env.centers.map((c, ci) => (
                        <circle
                          key={`envc-${env.id}-${ci}`}
                          cx={wx(c[0])}
                          cy={wy(c[1])}
                          r={wr(env.radius)}
                          className={styles.dynEnvCircle}
                          opacity={0.28 + (ci / Math.max(1, env.centers.length)) * 0.45}
                        />
                      ))}
                    </g>
                  ))}

                  {/* Reference path */}
                  <polyline points={refPathStr} className={styles.refPath} />

                  {/* Start & Goal tolerance disk */}
                  <circle
                    cx={wx(scenario.goal[0])}
                    cy={wy(scenario.goal[1])}
                    r={wr(scenario.goalTolerance)}
                    className={styles.goalZone}
                  />
                  <circle
                    cx={wx(scenario.goal[0])}
                    cy={wy(scenario.goal[1])}
                    r={4.2}
                    className={styles.goalCenter}
                  />
                  <circle
                    cx={wx(scenario.start.x)}
                    cy={wy(scenario.start.y)}
                    r={4}
                    className={styles.startDot}
                  />

                  {/* Obstacles: soft repulsion margin ring, robot-inflated collision ring, solid core */}
                  {activeRow.obstacles.map(obs => {
                    const isMover = obs.id === 'mover_cross';
                    const cx = wx(obs.x);
                    const cy = wy(obs.y);
                    return (
                      <g key={obs.id}>
                        <circle
                          cx={cx}
                          cy={cy}
                          r={wr(obs.radius + lim.robotRadius + scenario.safetyMargin)}
                          className={styles.obsMarginRing}
                        />
                        <circle
                          cx={cx}
                          cy={cy}
                          r={wr(obs.radius + lim.robotRadius)}
                          className={styles.obsInflatedRing}
                        />
                        <circle
                          cx={cx}
                          cy={cy}
                          r={wr(obs.radius)}
                          className={isMover ? styles.obsDynamicCore : styles.obsCore}
                        />
                      </g>
                    );
                  })}

                  {/* Greedy baseline overlay path */}
                  {params.showGreedyOverlay && params.controller !== 'greedy' && (
                    <polyline points={greedyOverlayStr} className={styles.greedyTrail} />
                  )}

                  {/* Representative candidate prediction rollouts */}
                  {displayPlanViz?.sampleTrajectories.map((sample, idx) => (
                    <polyline
                      key={`smp-${idx}`}
                      points={toPoly(sample.points)}
                      className={
                        sample.feasible ? styles.sampleFeasible : styles.sampleCollision
                      }
                      strokeWidth={sample.feasible ? 1.1 + sample.weight * 1.3 : 1.1}
                      opacity={sample.feasible ? 0.24 + sample.weight * 0.56 : 0.5}
                    />
                  ))}

                  {/* Blended mean trajectory (prominent colliding warning curve on bimodal fallback) */}
                  {displayPlanViz?.blendedTrajectory && (
                    <polyline
                      points={toPoly(displayPlanViz.blendedTrajectory)}
                      className={
                        displayPlanViz.blendedFeasible
                          ? styles.blendedFeasible
                          : styles.blendedCollision
                      }
                    />
                  )}

                  {/* Optimal chosen rollout trajectory */}
                  {displayPlanViz && displayPlanViz.bestTrajectory.length > 1 && (
                    <polyline
                      points={toPoly(displayPlanViz.bestTrajectory)}
                      className={styles.bestRollout}
                    />
                  )}

                  {/* Executed closed-loop history trail */}
                  {safeStepIdx > 0 && (
                    <polyline points={historyPtsStr} className={styles.historyTrail} />
                  )}

                  {/* Unicycle robot footprint + differential wheels + heading arrow */}
                  <g transform={`translate(${robCx.toFixed(1)} ${robCy.toFixed(1)}) rotate(${robDegSvg.toFixed(1)})`}>
                    <circle cx={0} cy={0} r={robRadPx} className={styles.robotFootprint} />
                    <rect
                      x={-robRadPx * 0.36}
                      y={-robRadPx * 0.96}
                      width={robRadPx * 0.72}
                      height={Math.max(2.6, robRadPx * 0.24)}
                      rx={1.4}
                      className={styles.robotWheel}
                    />
                    <rect
                      x={-robRadPx * 0.36}
                      y={robRadPx * 0.72}
                      width={robRadPx * 0.72}
                      height={Math.max(2.6, robRadPx * 0.24)}
                      rx={1.4}
                      className={styles.robotWheel}
                    />
                    <line
                      x1={-robRadPx * 0.35}
                      y1={0}
                      x2={robRadPx * 0.72}
                      y2={0}
                      className={styles.robotArrow}
                    />
                    <polyline
                      points={`${(robRadPx * 0.35).toFixed(1)},${(-robRadPx * 0.32).toFixed(1)} ${(robRadPx * 0.76).toFixed(1)},0 ${(robRadPx * 0.35).toFixed(1)},${(robRadPx * 0.32).toFixed(1)}`}
                      className={styles.robotArrow}
                    />
                  </g>

                  {/* Plot frame border */}
                  <rect
                    x={wsOffX}
                    y={wsOffY}
                    width={drawnW}
                    height={drawnH}
                    className={styles.axisBorder}
                  />

                  {/* Clamped non-overlapping annotation pills */}
                  {wsPills.map(pill => (
                    <g key={pill.id}>
                      <rect
                        x={pill.x - pill.w * 0.5}
                        y={pill.y - pill.h * 0.5}
                        width={pill.w}
                        height={pill.h}
                        rx={8.5}
                        className={pill.bgCls}
                      />
                      <text
                        x={pill.x}
                        y={pill.y + 3.2}
                        textAnchor="middle"
                        className={pill.textCls}>
                        {pill.label}
                      </text>
                    </g>
                  ))}
                </svg>

                <div className={styles.canvasFooter}>
                  <div className={styles.legendRow}>
                    <span>
                      <i className={`${styles.swatchLine} ${styles.swatchRef}`} aria-hidden="true" />
                      {t.legendRef}
                    </span>
                    <span>
                      <i className={`${styles.swatchLine} ${styles.swatchHistory}`} aria-hidden="true" />
                      {t.legendHistory}
                    </span>
                    <span>
                      <i className={`${styles.swatchLine} ${styles.swatchBest}`} aria-hidden="true" />
                      {t.legendBest}
                    </span>
                    <span>
                      <i className={`${styles.swatchLine} ${styles.swatchFeasible}`} aria-hidden="true" />
                      {t.legendFeasible}
                    </span>
                    <span>
                      <i className={`${styles.swatchLine} ${styles.swatchCollision}`} aria-hidden="true" />
                      {t.legendCollision}
                    </span>
                    <span>
                      <i className={`${styles.swatchLine} ${styles.swatchBimodal}`} aria-hidden="true" />
                      {t.legendBimodal}
                    </span>
                    {params.showGreedyOverlay && params.controller !== 'greedy' && (
                      <span>
                        <i className={`${styles.swatchLine} ${styles.swatchGreedy}`} aria-hidden="true" />
                        {t.legendGreedy}
                      </span>
                    )}
                    <span>
                      <i className={`${styles.swatchCircle} ${styles.swatchInflation}`} aria-hidden="true" />
                      {t.legendInflation}
                    </span>
                    {params.scenario === 'dynamic_obstacle' && (
                      <span>
                        <i className={`${styles.swatchCircle} ${styles.swatchDynEnv}`} aria-hidden="true" />
                        {t.legendDynEnvelope}
                      </span>
                    )}
                  </div>
                  <p className={styles.inspectMeta}>
                    {fillTpl(t.canvasFootnoteFmt, {
                      x: fmtNum(activeRow.x, 3),
                      y: fmtNum(activeRow.y, 3),
                      theta: fmtSigned(activeRow.theta, 2),
                      goalDist: fmtNum(activeRow.goal_dist_m, 3),
                      clear: fmtNum(activeRow.min_clearance_m, 3),
                      cte: fmtNum(activeRow.cte_m, 3),
                    })}
                  </p>
                </div>
              </div>
            </div>

            {/* SVG #2: Actuator Velocity Box, Slew Window & Acceleration Utilization */}
            <div className={styles.chartBlock}>
              <div className={styles.chartHeader}>
                <h4 className={styles.panelTitle}>
                  <Gauge size={15} aria-hidden="true" />
                  {t.gaugeTitle}
                </h4>
              </div>

              <div className={styles.svgFrame}>
                <svg
                  className={styles.sceneSvg}
                  viewBox={`0 0 ${G_W} ${G_H}`}
                  role="group"
                  aria-label={t.gaugeAriaLabel}>
                  {/* Row 1: Linear velocity v box & slew window */}
                  <text x={G_LABEL_X} y={32} className={styles.gaugeLabel}>
                    {t.gaugeLinearVel}
                  </text>
                  <rect
                    x={G_TRACK_X}
                    y={18}
                    width={G_TRACK_W}
                    height={20}
                    rx={6}
                    className={styles.gaugeTrack}
                  />
                  <line
                    x1={mapV(0)}
                    y1={14}
                    x2={mapV(0)}
                    y2={42}
                    className={styles.gaugeZeroTick}
                  />
                  <rect
                    x={mapV(slewVLo)}
                    y={20}
                    width={Math.max(3, mapV(slewVHi) - mapV(slewVLo))}
                    height={16}
                    rx={4}
                    className={styles.gaugeSlewBand}
                  />
                  <line
                    x1={mapV(gaugePrevV)}
                    y1={18}
                    x2={mapV(gaugePrevV)}
                    y2={38}
                    className={styles.gaugePrevTick}
                  />
                  <circle
                    cx={mapV(gaugeV)}
                    cy={28}
                    r={6.5}
                    className={
                      probeMode !== 'none' ? styles.gaugeCurDotWarn : styles.gaugeCurDot
                    }
                  />
                  <text x={G_TRACK_X} y={51} className={styles.axisLabel}>
                    {fmtNum(lim.vMin, 2)}
                  </text>
                  <text x={mapV(0)} y={51} textAnchor="middle" className={styles.axisLabel}>
                    0
                  </text>
                  <text
                    x={G_TRACK_X + G_TRACK_W}
                    y={51}
                    textAnchor="end"
                    className={styles.axisLabel}>
                    +{fmtNum(lim.vMax, 2)}
                  </text>
                  <text x={G_VAL_X} y={32} textAnchor="end" className={styles.gaugeValue}>
                    {fillTpl(t.mpsFmt, {val: fmtSigned(gaugeV, 2)})}
                  </text>

                  {/* Row 2: Angular velocity omega box & slew window */}
                  <text x={G_LABEL_X} y={84} className={styles.gaugeLabel}>
                    {t.gaugeAngularVel}
                  </text>
                  <rect
                    x={G_TRACK_X}
                    y={70}
                    width={G_TRACK_W}
                    height={20}
                    rx={6}
                    className={styles.gaugeTrack}
                  />
                  <line
                    x1={mapW(0)}
                    y1={66}
                    x2={mapW(0)}
                    y2={94}
                    className={styles.gaugeZeroTick}
                  />
                  <rect
                    x={mapW(slewWLo)}
                    y={72}
                    width={Math.max(3, mapW(slewWHi) - mapW(slewWLo))}
                    height={16}
                    rx={4}
                    className={styles.gaugeSlewBand}
                  />
                  <line
                    x1={mapW(gaugePrevW)}
                    y1={70}
                    x2={mapW(gaugePrevW)}
                    y2={90}
                    className={styles.gaugePrevTick}
                  />
                  <circle
                    cx={mapW(gaugeW)}
                    cy={80}
                    r={6.5}
                    className={
                      probeMode !== 'none' ? styles.gaugeCurDotWarn : styles.gaugeCurDot
                    }
                  />
                  <text x={G_TRACK_X} y={103} className={styles.axisLabel}>
                    -{fmtNum(lim.omegaMax, 1)}
                  </text>
                  <text x={mapW(0)} y={103} textAnchor="middle" className={styles.axisLabel}>
                    0
                  </text>
                  <text
                    x={G_TRACK_X + G_TRACK_W}
                    y={103}
                    textAnchor="end"
                    className={styles.axisLabel}>
                    +{fmtNum(lim.omegaMax, 1)}
                  </text>
                  <text x={G_VAL_X} y={84} textAnchor="end" className={styles.gaugeValue}>
                    {fillTpl(t.rpsFmt, {val: fmtSigned(gaugeW, 2)})}
                  </text>

                  {/* Row 3: Linear acceleration utilization */}
                  <text x={G_LABEL_X} y={136} className={styles.gaugeLabel}>
                    {t.gaugeLinearAcc}
                  </text>
                  <rect
                    x={G_TRACK_X}
                    y={124}
                    width={G_TRACK_W}
                    height={15}
                    rx={5}
                    className={styles.gaugeTrack}
                  />
                  <rect
                    x={G_TRACK_X}
                    y={124}
                    width={(linAccPct / 100) * G_TRACK_W}
                    height={15}
                    rx={5}
                    className={
                      linAccPct >= 92 ? styles.gaugeUtilFillHigh : styles.gaugeUtilFillOk
                    }
                  />
                  <text x={G_VAL_X} y={136} textAnchor="end" className={styles.gaugeValue}>
                    {fillTpl(t.pctFmt, {val: fmtNum(linAccPct, 0)})}
                  </text>

                  {/* Row 4: Angular acceleration utilization */}
                  <text x={G_LABEL_X} y={176} className={styles.gaugeLabel}>
                    {t.gaugeAngularAcc}
                  </text>
                  <rect
                    x={G_TRACK_X}
                    y={164}
                    width={G_TRACK_W}
                    height={15}
                    rx={5}
                    className={styles.gaugeTrack}
                  />
                  <rect
                    x={G_TRACK_X}
                    y={164}
                    width={(angAccPct / 100) * G_TRACK_W}
                    height={15}
                    rx={5}
                    className={
                      angAccPct >= 92 ? styles.gaugeUtilFillHigh : styles.gaugeUtilFillOk
                    }
                  />
                  <text x={G_VAL_X} y={176} textAnchor="end" className={styles.gaugeValue}>
                    {fillTpl(t.pctFmt, {val: fmtNum(angAccPct, 0)})}
                  </text>
                </svg>

                <div className={styles.canvasFooter}>
                  <div className={styles.legendRow}>
                    <span>
                      <i className={`${styles.swatchBox} ${styles.swatchSlew}`} aria-hidden="true" />
                      {t.gaugeSlewLegend}
                    </span>
                    <span>
                      <i className={styles.swatchPrev} aria-hidden="true" />
                      {t.gaugePrevLegend}
                    </span>
                    <span>
                      <i className={styles.swatchCur} aria-hidden="true" />
                      {t.gaugeCurLegend}
                    </span>
                  </div>
                  <p className={styles.inspectMeta}>
                    {fillTpl(t.gaugeFootnoteFmt, {
                      v: fmtSigned(gaugeV, 3),
                      vMin: fmtNum(lim.vMin, 2),
                      vMax: fmtNum(lim.vMax, 2),
                      w: fmtSigned(gaugeW, 3),
                      wMax: fmtNum(lim.omegaMax, 2),
                      vl: fmtNum(gaugeVLeft, 2),
                      vr: fmtNum(gaugeVRight, 2),
                    })}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Live Telemetry Cards */}
        <div className={styles.metricsGrid}>
          <div className={styles.metricCard}>
            <span className={styles.metricCardLabel}>{t.metricClearanceTitle}</span>
            <span className={`${styles.metricCardValue} ${clearToneCls}`}>
              {fillTpl(t.metersFmt, {val: fmtNum(activeRow.min_clearance_m, 3)})}
            </span>
            <span className={styles.metricCardSub}>
              {fillTpl(t.metricClearanceSubFmt, {
                margin: fmtNum(scenario.safetyMargin, 2),
                minAll: fmtNum(activeEpisode.summary.min_clearance_m, 3),
              })}
            </span>
          </div>

          <div className={styles.metricCard}>
            <span className={styles.metricCardLabel}>{t.metricEssTitle}</span>
            <span className={styles.metricCardValue}>{fmtNum(activeRow.ess, 2)}</span>
            <span className={styles.metricCardSub}>
              {fillTpl(t.metricEssSubFmt, {
                feas: activeRow.feasible_count,
                total: activeRow.total_samples,
                meanEss: fmtNum(activeEpisode.summary.mean_ess, 2),
              })}
            </span>
          </div>

          <div className={styles.metricCard}>
            <span className={styles.metricCardLabel}>{t.metricCteTitle}</span>
            <span className={styles.metricCardValue}>
              {fillTpl(t.metersFmt, {val: fmtNum(activeRow.cte_m, 3)})}
            </span>
            <span className={styles.metricCardSub}>
              {fillTpl(t.metricCteSubFmt, {
                goal: fmtNum(activeRow.goal_dist_m, 3),
                path: fmtNum(activeEpisode.summary.path_length_m, 2),
              })}
            </span>
          </div>

          <div className={styles.metricCard}>
            <span className={styles.metricCardLabel}>
              {fillTpl(t.metricWheelTitle, {wb: fmtNum(lim.wheelbase, 2)})}
            </span>
            <span className={styles.metricCardValue}>
              {fillTpl(t.wheelPairFmt, {
                vl: fmtNum(gaugeVLeft, 2),
                vr: fmtNum(gaugeVRight, 2),
              })}
            </span>
            <span className={styles.metricCardSub}>
              {fillTpl(t.metricWheelSubFmt, {
                alin: fmtSigned(aLinNow, 2),
                aang: fmtSigned(aAngNow, 2),
              })}
            </span>
          </div>
        </div>

        {/* 3-Controller Side-by-Side Comparison Table */}
        <section className={styles.tableSection} aria-labelledby={`${baseId}-comp-title`}>
          <h4 className={styles.panelTitle} id={`${baseId}-comp-title`}>
            <Activity size={15} aria-hidden="true" />
            {t.compTitle}
          </h4>
          <div className={styles.tableScroll}>
            <table className={styles.compTable}>
              <thead>
                <tr>
                  <th>{t.compColCtrl}</th>
                  <th>{t.compColH}</th>
                  <th>{t.compColStatus}</th>
                  <th>{t.compColSteps}</th>
                  <th>{t.compColPath}</th>
                  <th>{t.compColMinClr}</th>
                  <th>{t.compColMeanCte}</th>
                  <th>{t.compColEss}</th>
                  <th>{t.compColBimodal}</th>
                  <th>{t.compColLimits}</th>
                </tr>
              </thead>
              <tbody>
                {CONTROLLER_NAMES.map(ctrlName => {
                  const row = comparisonSummaries[ctrlName];
                  const isActive = params.controller === ctrlName;
                  return (
                    <tr
                      key={ctrlName}
                      className={isActive ? styles.compRowActive : undefined}
                      onClick={() => updateParam('controller', ctrlName)}>
                      <td>
                        <button
                          type="button"
                          className={styles.compCtrlBtn}
                          aria-pressed={isActive}
                          onClick={e => {
                            e.stopPropagation();
                            updateParam('controller', ctrlName);
                          }}>
                          <span>{t.controllers[ctrlName]}</span>
                          {isActive && <span className={styles.activeTag}>{t.compActiveTag}</span>}
                        </button>
                      </td>
                      <td>{row.horizon}</td>
                      <td>
                        <span
                          className={`${styles.statusCellPill} ${statusBadgeCls(
                            row.stop_reason,
                          )}`}>
                          {t.statusBadges[row.stop_reason]}
                        </span>
                      </td>
                      <td>{row.steps}</td>
                      <td>{fmtNum(row.path_length_m, 4)}</td>
                      <td>{fmtNum(row.min_clearance_m, 4)}</td>
                      <td>{fmtNum(row.mean_cte_m, 4)}</td>
                      <td>{fmtNum(row.mean_ess, 3)}</td>
                      <td>{row.bimodal_fallbacks}</td>
                      <td className={row.limits_ok ? styles.valSafe : styles.valDanger}>
                        {row.limits_ok ? t.compLimitsPass : t.compLimitsFail}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </figure>
  );
}
