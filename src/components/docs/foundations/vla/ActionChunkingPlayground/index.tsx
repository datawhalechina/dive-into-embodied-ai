import React, {useEffect, useId, useMemo, useState} from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  SkipForward,
  SlidersHorizontal,
} from 'lucide-react';
import {actionChunkingPlaygroundText} from './messages';
import {
  DT_MS,
  OBSTACLE_HALF_WIDTH,
  PARAM_BOUNDS,
  PRESET_ORDER,
  TOTAL_STEPS,
  createPresetParams,
  runActionChunkingSimulation,
  type ActionChunkingParams,
  type MaskMode,
  type PresetId,
  type ScenarioId,
} from './simulation';
import styles from './styles.module.css';

// SVG geometry constants for synchronized 50 Hz curves
const VIEW_W = 620;
const PAD_L = 48;
const PAD_R = 16;
const PLOT_W = VIEW_W - PAD_L - PAD_R;

const TRAJ_H = 224;
const TRAJ_TOP = 18;
const TRAJ_BOT = TRAJ_H - 28;

const ACCEL_H = 152;
const ACCEL_TOP = 16;
const ACCEL_BOT = ACCEL_H - 28;

const WEIGHT_H = 158;
const WEIGHT_TOP = 28;
const WEIGHT_BOT = WEIGHT_H - 28;

const Y_MIN = -1.3;
const Y_MAX = 1.3;
const STEP_TICKS = [0, 10, 20, 30, 40, 50, 60, 70, 79];
const SCENARIOS: readonly ScenarioId[] = ['bifurcation', 'unimodal'];
const MASK_MODES: readonly MaskMode[] = ['soft', 'hard'];

function clampVal(value: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, value));
}

function stepToX(tStep: number): number {
  return PAD_L + (clampVal(tStep, 0, TOTAL_STEPS - 1) / (TOTAL_STEPS - 1)) * PLOT_W;
}

function yToSvg(y: number): number {
  const clamped = clampVal(y, Y_MIN, Y_MAX);
  return TRAJ_BOT - ((clamped - Y_MIN) / (Y_MAX - Y_MIN)) * (TRAJ_BOT - TRAJ_TOP);
}

function fmt(value: number, digits = 2): string {
  return value.toFixed(digits);
}

export default function ActionChunkingPlayground(): React.JSX.Element {
  const t = actionChunkingPlaygroundText();
  const baseId = useId().replace(/:/g, '');

  const [preset, setPreset] = useState<PresetId>('steady_rtc');
  const [params, setParams] = useState<ActionChunkingParams>(() =>
    createPresetParams('steady_rtc'),
  );
  const [cursorStep, setCursorStep] = useState<number>(16);
  const [playing, setPlaying] = useState<boolean>(false);

  const result = useMemo(() => runActionChunkingSimulation(params), [params]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setCursorStep(prev => {
        if (prev >= TOTAL_STEPS - 1) {
          setPlaying(false);
          return TOTAL_STEPS - 1;
        }
        return prev + 1;
      });
    }, 90);
    return () => window.clearInterval(timer);
  }, [playing]);

  const safeCursor = clampVal(cursorStep, 0, TOTAL_STEPS - 1);
  const snap = result.points[safeCursor];
  const cursorX = stepToX(safeCursor);

  const selectPreset = (nextPreset: PresetId) => {
    setPlaying(false);
    setPreset(nextPreset);
    setParams(createPresetParams(nextPreset));
    if (nextPreset === 'deadline_miss') {
      setCursorStep(17);
    } else if (nextPreset === 'high_delay') {
      setCursorStep(20);
    } else if (nextPreset === 'short_horizon_bifurcation') {
      setCursorStep(12);
    } else if (nextPreset === 'unimodal_jitter') {
      setCursorStep(18);
    } else {
      setCursorStep(16);
    }
  };

  const updateParam = <K extends keyof ActionChunkingParams>(
    key: K,
    value: ActionChunkingParams[K],
  ) => {
    setParams(prev => ({...prev, [key]: value}));
  };

  const handleTogglePlay = () => {
    if (!playing && safeCursor >= TOTAL_STEPS - 1) {
      setCursorStep(0);
    }
    setPlaying(prev => !prev);
  };

  const handleStepForward = () => {
    setPlaying(false);
    setCursorStep(prev => (prev >= TOTAL_STEPS - 1 ? 0 : prev + 1));
  };

  const handleSvgClick = (event: React.MouseEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((event.clientX - rect.left) / rect.width) * VIEW_W;
    const ratio = (svgX - PAD_L) / PLOT_W;
    setPlaying(false);
    setCursorStep(Math.round(clampVal(ratio * (TOTAL_STEPS - 1), 0, TOTAL_STEPS - 1)));
  };

  // Dynamic Y scaling for second-difference acceleration plot
  const accelMaxRaw = Math.max(
    0.25,
    result.naiveMetrics.peakAbsAccel,
    result.teMetrics.peakAbsAccel,
    result.rtcMetrics.peakAbsAccel,
  );
  const accelBound = Math.ceil(accelMaxRaw * 1.15 * 10) / 10;
  const accelToSvg = (a: number) => {
    const clamped = clampVal(a, -accelBound, accelBound);
    return ACCEL_BOT - ((clamped + accelBound) / (2 * accelBound)) * (ACCEL_BOT - ACCEL_TOP);
  };

  const naivePts = result.points
    .map(p => `${stepToX(p.t).toFixed(1)},${yToSvg(p.naiveY).toFixed(1)}`)
    .join(' ');
  const tePts = result.points
    .map(p => `${stepToX(p.t).toFixed(1)},${yToSvg(p.teY).toFixed(1)}`)
    .join(' ');
  const rtcPts = result.points
    .map(p => `${stepToX(p.t).toFixed(1)},${yToSvg(p.rtcY).toFixed(1)}`)
    .join(' ');

  const naiveAccelPts = result.points
    .map(p => `${stepToX(p.t).toFixed(1)},${accelToSvg(p.naiveAccel).toFixed(1)}`)
    .join(' ');
  const teAccelPts = result.points
    .map(p => `${stepToX(p.t).toFixed(1)},${accelToSvg(p.teAccel).toFixed(1)}`)
    .join(' ');
  const rtcAccelPts = result.points
    .map(p => `${stepToX(p.t).toFixed(1)},${accelToSvg(p.rtcAccel).toFixed(1)}`)
    .join(' ');

  // Group contiguous ZOH underrun steps into clean SVG shaded rectangles
  const zohBands: Array<{start: number; end: number}> = [];
  for (let i = 0; i < result.points.length; i++) {
    if (result.points[i].rtcUnderrun) {
      const start = i;
      while (i + 1 < result.points.length && result.points[i + 1].rtcUnderrun) {
        i += 1;
      }
      zohBands.push({start, end: i});
    }
  }

  const obsTop = yToSvg(OBSTACLE_HALF_WIDTH);
  const obsBot = yToSvg(-OBSTACLE_HALF_WIDTH);
  const H = result.params.horizonH;
  const s = result.params.execHorizonS;
  const d = result.params.delayD;
  const barStepW = PLOT_W / Math.max(1, H);
  const overlapBoundary = Math.max(0, Math.min(H, result.effectiveMargin));
  const showDLine = d > 0 && d <= H;
  const showOverlapLine = overlapBoundary > 0 && overlapBoundary < H;
  const sameWeightBoundary = showDLine && showOverlapLine && d === overlapBoundary;
  const dLineX = PAD_L + d * barStepW;
  const overlapLineX = PAD_L + overlapBoundary * barStepW;
  const dLabelX = PAD_L + Math.min(PLOT_W - 18, Math.max(16, d * barStepW));
  const overlapLabelX = PAD_L + Math.min(PLOT_W - 34, Math.max(32, overlapBoundary * barStepW));
  const weightLabelsCollide =
    showDLine && showOverlapLine && Math.abs(dLabelX - overlapLabelX) < 64;
  const dLabelY = weightLabelsCollide ? WEIGHT_TOP - 16 : WEIGHT_TOP - 5;
  const overlapLabelY = WEIGHT_TOP - 5;

  const zoneText =
    snap.stepZone === 'zoh_underrun'
      ? t.zoneZoh
      : snap.stepZone === 'committed_prefix'
        ? t.zonePrefix
        : t.zoneNormal;

  const modeLabel = (mode: 1 | -1) => {
    if (result.params.scenario === 'unimodal') return t.modeUnimodal;
    return mode === 1 ? t.modePlus : t.modeMinus;
  };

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
            className={`${styles.stateBadge} ${result.feasible ? styles.badgeOk : styles.badgeDanger}`}>
            {result.feasible ? (
              <ShieldCheck size={15} aria-hidden="true" />
            ) : (
              <AlertTriangle size={15} aria-hidden="true" />
            )}
            {result.feasible ? t.badgeFeasible : t.badgeInfeasible}
          </span>
        </div>
      </figcaption>

      <div className={styles.interactiveBody} data-markdown-exclude>
        {/* Preset bar + cursor transport */}
        <section className={styles.presetSection} aria-label={t.controlsRegionLabel}>
          <div className={styles.presetTopRow}>
            <span className={styles.sectionLabel}>{t.presetsLabel}</span>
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
              <button type="button" className={styles.actionBtn} onClick={handleStepForward}>
                <SkipForward size={15} aria-hidden="true" />
                {t.stepForward}
              </button>
              <button
                type="button"
                className={styles.actionBtn}
                onClick={() => selectPreset(preset)}>
                <RotateCcw size={15} aria-hidden="true" />
                {t.resetPreset}
              </button>
            </div>
          </div>

          <div className={styles.presetGrid} role="group" aria-label={t.presetsLabel}>
            {PRESET_ORDER.map(id => (
              <button
                key={id}
                type="button"
                className={styles.presetBtn}
                aria-pressed={preset === id}
                onClick={() => selectPreset(id)}>
                {t.presets[id]}
              </button>
            ))}
          </div>
          <p className={styles.presetHint}>{t.presetHints[preset]}</p>
        </section>

        {/* Explicit infeasibility / deadline-miss banner */}
        {!result.feasible && (
          <div className={styles.alertBox} role="status" aria-live="polite">
            <AlertTriangle size={18} aria-hidden="true" style={{flexShrink: 0, marginTop: 2}} />
            <div>
              <strong>{t.alertHeading}</strong>
              <span>{t.alertReasons[result.feasibilityReason]}</span>
            </div>
          </div>
        )}

        {/* Main 2-column workspace */}
        <div className={styles.workspaceGrid}>
          {/* Left column: scenario, mask, sliders */}
          <div className={styles.controlsCol}>
            <h4 className={styles.panelTitle}>
              <SlidersHorizontal size={15} aria-hidden="true" />
              {t.paramsHeading}
            </h4>

            <div className={styles.toggleGroup}>
              <span className={styles.miniLabel}>{t.scenarioLabel}</span>
              <div className={styles.segmentedRow} role="group" aria-label={t.scenarioLabel}>
                {SCENARIOS.map(sc => (
                  <button
                    key={sc}
                    type="button"
                    className={styles.segBtn}
                    aria-pressed={result.params.scenario === sc}
                    onClick={() => updateParam('scenario', sc)}>
                    {t.scenarios[sc]}
                  </button>
                ))}
              </div>
            </div>

            <div className={styles.toggleGroup}>
              <span className={styles.miniLabel}>{t.maskModeLabel}</span>
              <div className={styles.segmentedRow} role="group" aria-label={t.maskModeLabel}>
                {MASK_MODES.map(mode => (
                  <button
                    key={mode}
                    type="button"
                    className={styles.segBtn}
                    aria-pressed={result.params.maskMode === mode}
                    onClick={() => updateParam('maskMode', mode)}>
                    {t.maskModes[mode]}
                  </button>
                ))}
              </div>
            </div>

            <div className={styles.sliderList}>
              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-d`}>{t.delayLabel}</label>
                  <span
                    className={`${styles.sliderValue} ${!result.feasible ? styles.valDanger : d / H >= 0.45 ? styles.valWarn : ''}`}>
                    d = {d} ({d * DT_MS} ms)
                  </span>
                </div>
                <input
                  id={`${baseId}-d`}
                  type="range"
                  min={PARAM_BOUNDS.delayD.min}
                  max={PARAM_BOUNDS.delayD.max}
                  step="1"
                  value={d}
                  onChange={e => updateParam('delayD', Number.parseInt(e.target.value, 10))}
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-h`}>{t.horizonLabel}</label>
                  <span className={styles.sliderValue}>
                    H = {H} ({H * DT_MS} ms)
                  </span>
                </div>
                <input
                  id={`${baseId}-h`}
                  type="range"
                  min={PARAM_BOUNDS.horizonH.min}
                  max={PARAM_BOUNDS.horizonH.max}
                  step="1"
                  value={H}
                  onChange={e => updateParam('horizonH', Number.parseInt(e.target.value, 10))}
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-s`}>{t.execHorizonLabel}</label>
                  <span
                    className={`${styles.sliderValue} ${s >= H ? styles.valDanger : ''}`}>
                    s = {s} ({s * DT_MS} ms)
                  </span>
                </div>
                <input
                  id={`${baseId}-s`}
                  type="range"
                  min={PARAM_BOUNDS.execHorizonS.min}
                  max={PARAM_BOUNDS.execHorizonS.max}
                  step="1"
                  value={s}
                  onChange={e => updateParam('execHorizonS', Number.parseInt(e.target.value, 10))}
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-beta`}>{t.betaLabel}</label>
                  <span className={styles.sliderValue}>
                    β = {fmt(result.params.guidanceBeta, 1)}
                  </span>
                </div>
                <input
                  id={`${baseId}-beta`}
                  type="range"
                  min={PARAM_BOUNDS.guidanceBeta.min}
                  max={PARAM_BOUNDS.guidanceBeta.max}
                  step="0.5"
                  value={result.params.guidanceBeta}
                  onChange={e => updateParam('guidanceBeta', Number.parseFloat(e.target.value))}
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-m`}>{t.teDecayLabel}</label>
                  <span className={styles.sliderValue}>
                    m = {fmt(result.params.teDecayM, 2)}
                  </span>
                </div>
                <input
                  id={`${baseId}-m`}
                  type="range"
                  min={PARAM_BOUNDS.teDecayM.min}
                  max={PARAM_BOUNDS.teDecayM.max}
                  step="0.02"
                  value={result.params.teDecayM}
                  onChange={e => updateParam('teDecayM', Number.parseFloat(e.target.value))}
                />
              </div>
            </div>

            <p className={styles.inlineNote}>{t.schedulerNote}</p>
          </div>

          {/* Right column: KPIs + 3 synchronized SVGs + cursor scrubber */}
          <div className={styles.viewportCol}>
            <dl className={styles.kpiGrid}>
              <div className={styles.kpiCard}>
                <dt>{t.kpiFeasibility}</dt>
                <dd className={result.feasible ? '' : styles.valDanger}>
                  {result.feasible ? 'OK' : 'MISS'} · {result.marginHMinusS}
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiFreezeRatio}</dt>
                <dd className={result.freezeRatio >= 0.45 ? styles.valWarn : ''}>
                  {fmt(result.freezeRatio * 100, 1)}% (s_eff={result.effectiveStrideS})
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiPeakAccel}</dt>
                <dd>
                  {fmt(result.naiveMetrics.peakAbsAccel, 2)} /{' '}
                  {fmt(result.teMetrics.peakAbsAccel, 2)} /{' '}
                  {fmt(result.rtcMetrics.peakAbsAccel, 2)}
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiSeamJump}</dt>
                <dd>
                  {fmt(result.naiveMetrics.maxSeamJump, 2)} /{' '}
                  {fmt(result.teMetrics.maxSeamJump, 2)} /{' '}
                  {fmt(result.rtcMetrics.maxSeamJump, 2)}
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiObstacle}</dt>
                <dd
                  className={
                    result.params.scenario === 'bifurcation' &&
                    result.teMetrics.obstacleViolations > 0
                      ? styles.valDanger
                      : ''
                  }>
                  {result.params.scenario === 'bifurcation'
                    ? `${result.naiveMetrics.obstacleViolations} / ${result.teMetrics.obstacleViolations} / ${result.rtcMetrics.obstacleViolations}`
                    : t.kpiObstacleNa}
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiUnderrun}</dt>
                <dd className={result.rtcMetrics.underrunSteps > 0 ? styles.valDanger : ''}>
                  {result.rtcMetrics.underrunSteps} / {result.teMetrics.underrunSteps}
                </dd>
              </div>
            </dl>

            {/* Plot 1: Trajectory position curves */}
            <div className={styles.chartBlock}>
              <div className={styles.chartHeader}>
                <h4 className={styles.panelTitle}>
                  <Activity size={15} aria-hidden="true" />
                  {t.trajHeading}
                </h4>
                <span
                  className={`${styles.tagPill} ${result.feasible ? styles.tagOk : styles.tagDanger}`}>
                  d={d}, H={H}, s={s}
                </span>
              </div>
              <div className={styles.svgFrame}>
                <svg
                  className={styles.interactiveSvg}
                  viewBox={`0 0 ${VIEW_W} ${TRAJ_H}`}
                  role="img"
                  aria-label={t.trajAriaLabel}
                  onClick={handleSvgClick}>
                  <defs>
                    <pattern
                      id={`${baseId}-obs-hatch`}
                      width="8"
                      height="8"
                      patternTransform="rotate(45 0 0)"
                      patternUnits="userSpaceOnUse">
                      <line x1="0" y1="0" x2="0" y2="8" className={styles.obstacleHatch} />
                    </pattern>
                  </defs>

                  {/* ZOH underrun bands */}
                  {zohBands.map((band, idx) => {
                    const x1 = stepToX(band.start);
                    const x2 = stepToX(Math.min(TOTAL_STEPS - 1, band.end + 0.5));
                    return (
                      <rect
                        key={`zoh-${idx}`}
                        x={x1}
                        y={TRAJ_TOP}
                        width={Math.max(5, x2 - x1)}
                        height={TRAJ_BOT - TRAJ_TOP}
                        className={styles.zohBand}
                      />
                    );
                  })}

                  {/* Horizontal grid & y ticks */}
                  {[-1.0, -0.5, 0, 0.5, 1.0].map(val => (
                    <g key={`yt-${val}`}>
                      <line
                        x1={PAD_L}
                        y1={yToSvg(val)}
                        x2={VIEW_W - PAD_R}
                        y2={yToSvg(val)}
                        className={val === 0 ? styles.zeroLine : styles.gridLine}
                      />
                      <text
                        x={PAD_L - 6}
                        y={yToSvg(val) + 3.5}
                        textAnchor="end"
                        className={styles.axisLabel}>
                        {val.toFixed(1)}
                      </text>
                    </g>
                  ))}

                  {/* Vertical step grid & chunk markers */}
                  {STEP_TICKS.map(st => (
                    <g key={`xt-${st}`}>
                      <line
                        x1={stepToX(st)}
                        y1={TRAJ_TOP}
                        x2={stepToX(st)}
                        y2={TRAJ_BOT}
                        className={styles.gridLine}
                      />
                      <text
                        x={stepToX(st)}
                        y={TRAJ_H - 9}
                        textAnchor="middle"
                        className={styles.axisLabel}>
                        {st}
                      </text>
                    </g>
                  ))}
                  {result.points.map(p =>
                    p.isReplacementBoundary ? (
                      <line
                        key={`rep-${p.t}`}
                        x1={stepToX(p.t)}
                        y1={TRAJ_TOP}
                        x2={stepToX(p.t)}
                        y2={TRAJ_BOT}
                        className={styles.replaceLine}
                      />
                    ) : p.isLaunchBoundary ? (
                      <line
                        key={`lau-${p.t}`}
                        x1={stepToX(p.t)}
                        y1={TRAJ_TOP}
                        x2={stepToX(p.t)}
                        y2={TRAJ_BOT}
                        className={styles.launchLine}
                      />
                    ) : null,
                  )}

                  {/* Obstacle band in bifurcation mode */}
                  {result.params.scenario === 'bifurcation' && (
                    <g>
                      <rect
                        x={PAD_L}
                        y={obsTop}
                        width={PLOT_W}
                        height={obsBot - obsTop}
                        className={styles.obstacleRect}
                      />
                      <rect
                        x={PAD_L}
                        y={obsTop}
                        width={PLOT_W}
                        height={obsBot - obsTop}
                        fill={`url(#${baseId}-obs-hatch)`}
                      />
                      <rect
                        x={PAD_L + 8}
                        y={(obsTop + obsBot) / 2 - 9}
                        width={108}
                        height={18}
                        rx="4"
                        className={styles.obstacleLabelBg}
                      />
                      <text
                        x={PAD_L + 62}
                        y={(obsTop + obsBot) / 2 + 3.5}
                        textAnchor="middle"
                        className={styles.obstacleLabel}>
                        {t.obstacleLabel}
                      </text>
                    </g>
                  )}

                  {/* Three trajectory polylines */}
                  <polyline points={naivePts} className={styles.curveNaive} />
                  <polyline points={tePts} className={styles.curveTe} />
                  <polyline points={rtcPts} className={styles.curveRtc} />

                  {/* Highlight TE obstacle penetrations */}
                  {result.points.map(p =>
                    p.teObstacleHit ? (
                      <circle
                        key={`hit-${p.t}`}
                        cx={stepToX(p.t)}
                        cy={yToSvg(p.teY)}
                        r="3"
                        className={styles.hitDot}
                      />
                    ) : null,
                  )}

                  {/* Cursor */}
                  <line
                    x1={cursorX}
                    y1={TRAJ_TOP - 4}
                    x2={cursorX}
                    y2={TRAJ_BOT + 2}
                    className={styles.cursorLine}
                  />
                  <polygon
                    points={`${cursorX - 5},${TRAJ_TOP - 9} ${cursorX + 5},${TRAJ_TOP - 9} ${cursorX},${TRAJ_TOP - 2}`}
                    className={styles.cursorHandle}
                  />
                </svg>
              </div>
              <div className={styles.legendRow}>
                <span>
                  <i className={`${styles.lineSwatch} ${styles.swatchNaive}`} />
                  {t.legendNaive}
                </span>
                <span>
                  <i className={`${styles.lineSwatch} ${styles.swatchTe}`} />
                  {t.legendTe}
                </span>
                <span>
                  <i className={`${styles.lineSwatch} ${styles.swatchRtc}`} />
                  {t.legendRtc}
                </span>
                {result.params.scenario === 'bifurcation' && (
                  <span>
                    <i className={`${styles.boxSwatch} ${styles.swatchDot}`} />
                    {t.legendObstacleHit}
                  </span>
                )}
                {zohBands.length > 0 && (
                  <span>
                    <i className={`${styles.boxSwatch} ${styles.swatchZoh}`} />
                    {t.legendZoh}
                  </span>
                )}
              </div>
              <p className={styles.svgHint}>{t.trajHint}</p>
            </div>

            {/* Plot 2: Second-difference acceleration impulses */}
            <div className={styles.chartBlock}>
              <div className={styles.chartHeader}>
                <h4 className={styles.panelTitle}>{t.accelHeading}</h4>
                <span className={styles.tagPill}>±{fmt(accelBound, 2)}</span>
              </div>
              <div className={styles.svgFrame}>
                <svg
                  className={styles.interactiveSvg}
                  viewBox={`0 0 ${VIEW_W} ${ACCEL_H}`}
                  role="img"
                  aria-label={t.accelAriaLabel}
                  onClick={handleSvgClick}>
                  {[-accelBound, 0, accelBound].map((val, idx) => (
                    <g key={`at-${idx}`}>
                      <line
                        x1={PAD_L}
                        y1={accelToSvg(val)}
                        x2={VIEW_W - PAD_R}
                        y2={accelToSvg(val)}
                        className={val === 0 ? styles.zeroLine : styles.gridLine}
                      />
                      <text
                        x={PAD_L - 6}
                        y={accelToSvg(val) + 3.5}
                        textAnchor="end"
                        className={styles.axisLabel}>
                        {val === 0 ? '0.0' : fmt(val, 2)}
                      </text>
                    </g>
                  ))}
                  {STEP_TICKS.map(st => (
                    <g key={`axt-${st}`}>
                      <line
                        x1={stepToX(st)}
                        y1={ACCEL_TOP}
                        x2={stepToX(st)}
                        y2={ACCEL_BOT}
                        className={styles.gridLine}
                      />
                      <text
                        x={stepToX(st)}
                        y={ACCEL_H - 9}
                        textAnchor="middle"
                        className={styles.axisLabel}>
                        {st}
                      </text>
                    </g>
                  ))}

                  <polyline points={naiveAccelPts} className={styles.curveNaive} />
                  <polyline points={teAccelPts} className={styles.curveTe} />
                  <polyline points={rtcAccelPts} className={styles.curveRtc} />

                  <line
                    x1={cursorX}
                    y1={ACCEL_TOP - 2}
                    x2={cursorX}
                    y2={ACCEL_BOT + 2}
                    className={styles.cursorLine}
                  />
                </svg>
              </div>
            </div>

            {/* Plot 3: W_i three-zone weight distribution */}
            <div className={styles.chartBlock}>
              <div className={styles.chartHeader}>
                <h4 className={styles.panelTitle}>
                  <BarChart3 size={15} aria-hidden="true" />
                  {t.weightsHeading}
                </h4>
                <span className={styles.tagPill}>
                  ΣW = {fmt(result.weights.weightSum, 2)}
                </span>
              </div>
              <div className={styles.svgFrame}>
                <svg
                  className={styles.plotSvg}
                  viewBox={`0 0 ${VIEW_W} ${WEIGHT_H}`}
                  role="img"
                  aria-label={t.weightsAriaLabel}>
                  <defs>
                    <pattern
                      id={`${baseId}-ovf-hatch`}
                      width="6"
                      height="6"
                      patternTransform="rotate(-45 0 0)"
                      patternUnits="userSpaceOnUse">
                      <line x1="0" y1="0" x2="0" y2="6" className={styles.barOverflowHatch} />
                    </pattern>
                  </defs>

                  {[0, 0.5, 1.0].map(val => {
                    const y = WEIGHT_BOT - val * (WEIGHT_BOT - WEIGHT_TOP);
                    return (
                      <g key={`wy-${val}`}>
                        <line
                          x1={PAD_L}
                          y1={y}
                          x2={VIEW_W - PAD_R}
                          y2={y}
                          className={val === 0 ? styles.zeroLine : styles.gridLine}
                        />
                        <text
                          x={PAD_L - 6}
                          y={y + 3.5}
                          textAnchor="end"
                          className={styles.axisLabel}>
                          {val.toFixed(1)}
                        </text>
                      </g>
                    );
                  })}

                  {result.weights.entries.map(entry => {
                    const bx = PAD_L + entry.index * barStepW + 1;
                    const bw = Math.max(2, barStepW - 2);
                    const bh =
                      entry.zone === 'free'
                        ? 4
                        : Math.max(2, entry.weight * (WEIGHT_BOT - WEIGHT_TOP));
                    const by = WEIGHT_BOT - bh;
                    const cls =
                      entry.zone === 'frozen'
                        ? styles.barFrozen
                        : entry.zone === 'soft'
                          ? styles.barSoft
                          : entry.zone === 'overflow_pad'
                            ? styles.barOverflow
                            : styles.barFree;
                    return (
                      <g key={`w-${entry.index}`}>
                        <rect x={bx} y={by} width={bw} height={bh} rx="1.5" className={cls} />
                        {entry.zone === 'overflow_pad' && (
                          <rect
                            x={bx}
                            y={by}
                            width={bw}
                            height={bh}
                            rx="1.5"
                            fill={`url(#${baseId}-ovf-hatch)`}
                          />
                        )}
                      </g>
                    );
                  })}

                  {/* Vertical boundary markers for d and H - s_eff */}
                  {showDLine && (
                    <g>
                      <line
                        x1={dLineX}
                        y1={WEIGHT_TOP - 2}
                        x2={dLineX}
                        y2={WEIGHT_BOT}
                        className={styles.weightDivider}
                      />
                      <text
                        x={dLabelX}
                        y={dLabelY}
                        textAnchor="middle"
                        className={styles.axisTitle}>
                        d={d}
                      </text>
                    </g>
                  )}
                  {showOverlapLine && (
                    <g>
                      {!sameWeightBoundary && (
                        <line
                          x1={overlapLineX}
                          y1={WEIGHT_TOP - 2}
                          x2={overlapLineX}
                          y2={WEIGHT_BOT}
                          className={styles.weightDivider}
                        />
                      )}
                      <text
                        x={overlapLabelX}
                        y={overlapLabelY}
                        textAnchor="middle"
                        className={styles.axisTitle}>
                        H−s_eff={result.effectiveMargin}
                      </text>
                    </g>
                  )}

                  {/* X index ticks */}
                  {[0, Math.floor((H - 1) / 4), Math.floor((H - 1) / 2), Math.floor(((H - 1) * 3) / 4), H - 1]
                    .filter((v, idx, arr) => arr.indexOf(v) === idx)
                    .map(idxVal => (
                      <text
                        key={`wx-${idxVal}`}
                        x={PAD_L + idxVal * barStepW + barStepW / 2}
                        y={WEIGHT_H - 9}
                        textAnchor="middle"
                        className={styles.axisLabel}>
                        {idxVal}
                      </text>
                    ))}
                </svg>
              </div>
              <div className={styles.legendRow}>
                <span>
                  <i className={`${styles.boxSwatch} ${styles.swatchFrozen}`} />
                  {t.weightFrozen}: {result.weights.frozenCount}
                </span>
                <span>
                  <i className={`${styles.boxSwatch} ${styles.swatchSoft}`} />
                  {t.weightSoft}: {result.weights.softCount}
                </span>
                <span>
                  <i className={`${styles.boxSwatch} ${styles.swatchFree}`} />
                  {t.weightFree}: {result.weights.freeCount}
                </span>
                {result.weights.overflowPadCount > 0 && (
                  <span>
                    <i className={`${styles.boxSwatch} ${styles.swatchOverflow}`} />
                    {t.weightOverflow}: {result.weights.overflowPadCount}
                  </span>
                )}
              </div>
            </div>

            {/* Scrubber & snapshot */}
            <div className={styles.scrubberRow}>
              <div className={styles.sliderHead}>
                <label htmlFor={`${baseId}-cursor`}>{t.cursorLabel}</label>
                <span className={styles.sliderValue}>
                  t = {snap.t} ({snap.timeMs} ms)
                </span>
              </div>
              <input
                id={`${baseId}-cursor`}
                type="range"
                min="0"
                max={TOTAL_STEPS - 1}
                step="1"
                value={safeCursor}
                onChange={e => {
                  setPlaying(false);
                  setCursorStep(Number.parseInt(e.target.value, 10));
                }}
              />
              <dl className={styles.snapGrid}>
                <div>
                  <dt>{t.snapStep}</dt>
                  <dd>
                    t={snap.t} / {snap.timeMs} ms
                  </dd>
                </div>
                <div>
                  <dt>{t.snapZone}</dt>
                  <dd className={snap.stepZone === 'zoh_underrun' ? styles.valDanger : ''}>
                    {zoneText}
                  </dd>
                </div>
                <div>
                  <dt>{t.snapChunk}</dt>
                  <dd>#{snap.activeChunkId}</dd>
                </div>
                <div>
                  <dt>{t.snapNaive}</dt>
                  <dd>
                    {fmt(snap.naiveY, 2)} / {fmt(snap.naiveAccel, 2)}
                  </dd>
                </div>
                <div>
                  <dt>{t.snapTe}</dt>
                  <dd className={snap.teObstacleHit ? styles.valDanger : ''}>
                    {fmt(snap.teY, 2)} / n={snap.teCandidateCount}
                  </dd>
                </div>
                <div>
                  <dt>{t.snapRtc}</dt>
                  <dd>
                    {fmt(snap.rtcY, 2)} / {fmt(snap.rtcAccel, 2)}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>

        {/* Chunk schedule audit table */}
        <section className={styles.logSection} aria-labelledby={`${baseId}-table-title`}>
          <h4 className={styles.panelTitle} id={`${baseId}-table-title`}>
            {t.tableHeading}
          </h4>
          <div
            className={styles.logScroll}
            tabIndex={0}
            role="region"
            aria-label={t.tableHeading}>
            <table className={styles.logTable}>
              <thead>
                <tr>
                  <th>{t.colChunkId}</th>
                  <th>{t.colStartAvail}</th>
                  <th>{t.colStride}</th>
                  <th>{t.colOverlapPad}</th>
                  <th>{t.colModes}</th>
                  <th>{t.colProbPlus}</th>
                  <th>{t.colStatus}</th>
                </tr>
              </thead>
              <tbody>
                {result.chunks.map(ch => (
                  <tr key={ch.id}>
                    <td className={styles.num}>#{ch.id}</td>
                    <td className={styles.num}>
                      {ch.tStart} → {ch.tAvail}
                    </td>
                    <td className={styles.num}>{ch.sEff}</td>
                    <td className={styles.num}>
                      {ch.validOverlapSteps} / {ch.paddedSteps}
                    </td>
                    <td>
                      {modeLabel(ch.preferredMode)} / {modeLabel(ch.rtcEndMode)}
                    </td>
                    <td className={styles.num}>{fmt(ch.rtcMeanProbPlusFinal, 3)}</td>
                    <td>
                      {ch.id === 0 ? (
                        <span className={`${styles.statusTag} ${styles.tagWarm}`}>
                          {t.statusWarm}
                        </span>
                      ) : ch.hitUnderrunBeforeAvail ? (
                        <span className={`${styles.statusTag} ${styles.tagDanger}`}>
                          {t.statusUnderrun}
                        </span>
                      ) : (
                        <span className={`${styles.statusTag} ${styles.tagOk}`}>
                          {t.statusOnTime}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </figure>
  );
}
