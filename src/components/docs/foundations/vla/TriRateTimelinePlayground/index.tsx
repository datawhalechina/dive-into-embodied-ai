import React, {useEffect, useId, useMemo, useState} from 'react';
import {
  Activity,
  AlertOctagon,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SkipForward,
  Timer,
} from 'lucide-react';
import {triRatePlaygroundText} from './messages';
import {
  PRESET_ORDER,
  SAFETY_CONFIG,
  SAFETY_STATE_ORDER,
  SIM_DURATION_S,
  TOTAL_TICKS,
  clamp,
  createPresetConfig,
  roundNum,
  runTriRateSimulation,
  type ObsFaultMode,
  type PresetId,
  type SafetyState,
  type TriRateParams,
  type TriRateSimConfig,
} from './simulation';
import styles from './styles.module.css';

// SVG geometry constants for synchronized 0–6 s plots
const VIEW_W = 620;
const PAD_L = 78;
const PAD_R = 16;
const PLOT_W = VIEW_W - PAD_L - PAD_R;

const TL_H = 194;
const BUF_H = 104;
const CURVES_H = 260;

function tx(tS: number): number {
  return PAD_L + (clamp(tS, 0, SIM_DURATION_S) / SIM_DURATION_S) * PLOT_W;
}

function fmt(value: number, digits = 2): string {
  return value.toFixed(digits);
}

function fmtPct(ratio: number): string {
  return `${(ratio * 100).toFixed(1)}%`;
}

function stateCodeShort(state: SafetyState): string {
  if (state === 'L0_NOMINAL') return 'L0';
  if (state === 'L1_AGENT_STALE') return 'L1';
  if (state === 'L2_VLA_UNDERRUN') return 'L2';
  return 'L3';
}

function renderStateIcon(state: SafetyState): React.JSX.Element {
  if (state === 'L3_SAFE_DAMP_ESTOP') {
    return <AlertOctagon size={15} aria-hidden="true" />;
  }
  if (state === 'L2_VLA_UNDERRUN' || state === 'L1_AGENT_STALE') {
    return <ShieldAlert size={15} aria-hidden="true" />;
  }
  return <ShieldCheck size={15} aria-hidden="true" />;
}

const TIME_TICKS = [0, 1, 2, 3, 4, 5, 6];
const OBS_FAULT_MODES: readonly ObsFaultMode[] = [
  'none',
  'stale',
  'future_skew',
];

export default function TriRateTimelinePlayground(): React.JSX.Element {
  const t = triRatePlaygroundText();
  const baseId = useId().replace(/:/g, '');

  const [config, setConfig] = useState<TriRateSimConfig>(() =>
    createPresetConfig('nominal'),
  );
  const [cursorS, setCursorS] = useState<number>(2.4);
  const [playing, setPlaying] = useState<boolean>(false);
  const [resetKeyInput, setResetKeyInput] = useState<string>('rst-live-1');
  const [operatorAck, setOperatorAck] = useState<boolean>(false);
  const [allFaultsCleared, setAllFaultsCleared] = useState<boolean>(true);
  const [nextEventId, setNextEventId] = useState<number>(100);

  const result = useMemo(() => runTriRateSimulation(config), [config]);

  useEffect(() => {
    if (!playing) return;
    let rafId = 0;
    let lastTs = 0;
    const stepFrame = (ts: number) => {
      if (lastTs === 0) lastTs = ts;
      const elapsedS = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      setCursorS(prev => {
        const next = prev + elapsedS;
        if (next >= SIM_DURATION_S) {
          setPlaying(false);
          return SIM_DURATION_S;
        }
        return roundNum(next, 3);
      });
      rafId = window.requestAnimationFrame(stepFrame);
    };
    rafId = window.requestAnimationFrame(stepFrame);
    return () => window.cancelAnimationFrame(rafId);
  }, [playing]);

  const cursorTick = clamp(
    Math.round(cursorS / SAFETY_CONFIG.dtPdS),
    0,
    TOTAL_TICKS - 1,
  );
  const snap = result.fullTickSnapshots[cursorTick];
  const cursorX = tx(snap.tS);

  const updateParam = <K extends keyof TriRateParams>(
    key: K,
    value: TriRateParams[K],
  ) => {
    setConfig(prev => ({
      ...prev,
      params: {...prev.params, [key]: value},
    }));
  };

  const selectPreset = (preset: PresetId) => {
    setPlaying(false);
    setConfig(createPresetConfig(preset));
    if (preset === 'nan_estop_reset') {
      setCursorS(3.6);
      setResetKeyInput('rst-0');
    } else if (preset === 'agent_stale_l1') {
      setCursorS(3.4);
    } else if (preset === 'vla_underrun_l2') {
      setCursorS(2.35);
    } else if (preset === 'timeout_latch_l3') {
      setCursorS(3.2);
    } else if (preset === 'rtc_low_margin') {
      setCursorS(2.0);
    } else {
      setCursorS(2.4);
    }
  };

  const handleResetScenario = () => {
    selectPreset(config.preset);
  };

  const handleStepForward = () => {
    setPlaying(false);
    setCursorS(prev =>
      prev >= SIM_DURATION_S ? 0 : roundNum(Math.min(SIM_DURATION_S, prev + 0.1), 2),
    );
  };

  const handleTogglePlay = () => {
    if (!playing && cursorS >= SIM_DURATION_S) {
      setCursorS(0);
    }
    setPlaying(prev => !prev);
  };

  const handleTriggerBypass = (kind: 'safe_stop' | 'estop') => {
    const atS = roundNum(clamp(snap.tS, 0.02, SIM_DURATION_S - 0.02), 3);
    const id = nextEventId;
    setNextEventId(prev => prev + 1);
    setConfig(prev => ({
      ...prev,
      bypassEvents: [...prev.bypassEvents, {id, atS, kind}],
    }));
  };

  const handleSendResetEstop = () => {
    const atS = roundNum(clamp(snap.tS, 0.02, SIM_DURATION_S - 0.02), 3);
    const id = nextEventId;
    setNextEventId(prev => prev + 1);
    setConfig(prev => ({
      ...prev,
      resetAttempts: [
        ...prev.resetAttempts,
        {
          id,
          atS,
          idempotencyKey: resetKeyInput,
          operatorAck,
          allFaultsCleared,
        },
      ],
    }));
  };

  const handleTimelineClick = (event: React.MouseEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((event.clientX - rect.left) / rect.width) * VIEW_W;
    const nextT = ((svgX - PAD_L) / PLOT_W) * SIM_DURATION_S;
    setPlaying(false);
    setCursorS(roundNum(clamp(nextT, 0, SIM_DURATION_S), 2));
  };

  // Precompute SVG polyline points for buffer & command curves
  const H = Math.max(5, Math.round(config.params.chunkHorizonH));
  const bufTop = 18;
  const bufBot = 82;
  const bufY = (steps: number) =>
    bufBot - (clamp(steps, 0, H) / H) * (bufBot - bufTop);

  const bufPoints = result.pdSamples
    .map(p => `${tx(p.tS).toFixed(1)},${bufY(p.remainingSteps).toFixed(1)}`)
    .join(' ');
  const bufAreaPoints = `${tx(0).toFixed(1)},${bufBot} ${bufPoints} ${tx(SIM_DURATION_S).toFixed(1)},${bufBot}`;

  // Sub-plot coordinates inside CURVES SVG
  const qTop = 20;
  const qBot = 86;
  const qY = (q: number) => qBot - ((clamp(q, -0.8, 0.8) + 0.8) / 1.6) * (qBot - qTop);
  const qRefPts = result.pdSamples
    .map(p => `${tx(p.tS).toFixed(1)},${qY(p.qRef).toFixed(1)}`)
    .join(' ');
  const qCmdPts = result.pdSamples
    .map(p => `${tx(p.tS).toFixed(1)},${qY(p.qCmd).toFixed(1)}`)
    .join(' ');

  const vTop = 108;
  const vBot = 172;
  const vY = (v: number) => vBot - ((clamp(v, -2.4, 2.4) + 2.4) / 4.8) * (vBot - vTop);
  const vCmdPts = result.pdSamples
    .map(p => `${tx(p.tS).toFixed(1)},${vY(p.dqCmd).toFixed(1)}`)
    .join(' ');

  const gTop = 194;
  const gBot = 238;
  const gY = (g: number) => gBot - (clamp(g, 0, 1.75) / 1.75) * (gBot - gTop);
  const kpPts = result.pdSamples
    .map(p => `${tx(p.tS).toFixed(1)},${gY(p.kpScale).toFixed(1)}`)
    .join(' ');
  const kdPts = result.pdSamples
    .map(p => `${tx(p.tS).toFixed(1)},${gY(p.kdScale).toFixed(1)}`)
    .join(' ');

  const marginHMinusS = H - result.sTrigger;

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
          <span className={`${styles.stateBadge} ${styles[`badge_${snap.state}`]}`}>
            {renderStateIcon(snap.state)}
            {t.stateShort[snap.state]}
          </span>
        </div>
      </figcaption>

      <div className={styles.interactiveBody} data-markdown-exclude>
        {/* Top bar: scenario presets + transport */}
        <section
          className={styles.presetSection}
          aria-label={t.controlsRegionLabel}>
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
              <button
                type="button"
                className={styles.actionBtn}
                onClick={handleStepForward}>
                <SkipForward size={15} aria-hidden="true" />
                {t.stepForward}
              </button>
              <button
                type="button"
                className={styles.actionBtn}
                onClick={handleResetScenario}>
                <RotateCcw size={15} aria-hidden="true" />
                {t.resetScenario}
              </button>
            </div>
          </div>

          <div
            className={styles.presetGrid}
            role="group"
            aria-label={t.presetsLabel}>
            {PRESET_ORDER.map(preset => (
              <button
                key={preset}
                type="button"
                className={styles.presetBtn}
                aria-pressed={config.preset === preset}
                onClick={() => selectPreset(preset)}>
                {t.presets[preset]}
              </button>
            ))}
          </div>
          <p className={styles.presetHint}>{t.presetHints[config.preset]}</p>
        </section>

        {/* Main 2-column workspace */}
        <div className={styles.workspaceGrid}>
          {/* Left column: sliders, faults, reset_estop panel */}
          <div className={styles.controlsCol}>
            <h4 className={styles.panelTitle}>
              <Timer size={15} aria-hidden="true" />
              {t.slidersHeading}
            </h4>

            <div className={styles.sliderList}>
              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-vlm`}>{t.vlmLatencyLabel}</label>
                  <span
                    className={`${styles.sliderValue} ${config.params.vlmLatencyMs > 2000 ? styles.valWarn : ''}`}>
                    {Math.round(config.params.vlmLatencyMs)} ms
                  </span>
                </div>
                <input
                  id={`${baseId}-vlm`}
                  type="range"
                  min="50"
                  max="2800"
                  step="10"
                  value={config.params.vlmLatencyMs}
                  onChange={e =>
                    updateParam('vlmLatencyMs', Number.parseFloat(e.target.value))
                  }
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-vla`}>{t.vlaLatencyLabel}</label>
                  <span
                    className={`${styles.sliderValue} ${config.params.vlaLatencyMs > 160 ? styles.valWarn : ''}`}>
                    {Math.round(config.params.vlaLatencyMs)} ms
                  </span>
                </div>
                <input
                  id={`${baseId}-vla`}
                  type="range"
                  min="16"
                  max="350"
                  step="2"
                  value={config.params.vlaLatencyMs}
                  onChange={e =>
                    updateParam('vlaLatencyMs', Number.parseFloat(e.target.value))
                  }
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-h`}>{t.chunkHorizonLabel}</label>
                  <span
                    className={`${styles.sliderValue} ${H < 12 ? styles.valWarn : ''}`}>
                    H = {H} ({fmt(H * SAFETY_CONFIG.dtVlaS, 2)} s)
                  </span>
                </div>
                <input
                  id={`${baseId}-h`}
                  type="range"
                  min="5"
                  max="50"
                  step="1"
                  value={H}
                  onChange={e =>
                    updateParam('chunkHorizonH', Number.parseInt(e.target.value, 10))
                  }
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-jit`}>{t.networkJitterLabel}</label>
                  <span
                    className={`${styles.sliderValue} ${config.params.networkJitterMs > 60 ? styles.valWarn : ''}`}>
                    {Math.round(config.params.networkJitterMs)} ms
                  </span>
                </div>
                <input
                  id={`${baseId}-jit`}
                  type="range"
                  min="0"
                  max="240"
                  step="5"
                  value={config.params.networkJitterMs}
                  onChange={e =>
                    updateParam('networkJitterMs', Number.parseFloat(e.target.value))
                  }
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-pdj`}>{t.pdJitterLabel}</label>
                  <span
                    className={`${styles.sliderValue} ${!result.pdBudget.budgetOk || !result.pdBudget.jitterOk ? styles.valDanger : ''}`}>
                    {fmt(config.params.pdJitterMs, 2)} ms
                  </span>
                </div>
                <input
                  id={`${baseId}-pdj`}
                  type="range"
                  min="0"
                  max="2.0"
                  step="0.05"
                  value={config.params.pdJitterMs}
                  onChange={e =>
                    updateParam('pdJitterMs', Number.parseFloat(e.target.value))
                  }
                />
              </div>
            </div>

            {/* Fault Injection toggles */}
            <div className={styles.subDivider}>
              <h4 className={styles.panelTitle}>{t.faultsHeading}</h4>
              <div className={styles.toggleList}>
                <label className={styles.toggleRow} htmlFor={`${baseId}-f-agent`}>
                  <input
                    id={`${baseId}-f-agent`}
                    type="checkbox"
                    checked={config.faults.agentDisconnect}
                    onChange={e =>
                      setConfig(prev => ({
                        ...prev,
                        faults: {...prev.faults, agentDisconnect: e.target.checked},
                      }))
                    }
                  />
                  <span>{t.faultAgentDisconnect}</span>
                </label>
                <label className={styles.toggleRow} htmlFor={`${baseId}-f-stall`}>
                  <input
                    id={`${baseId}-f-stall`}
                    type="checkbox"
                    checked={config.faults.vlaStall}
                    onChange={e =>
                      setConfig(prev => ({
                        ...prev,
                        faults: {...prev.faults, vlaStall: e.target.checked},
                      }))
                    }
                  />
                  <span>{t.faultVlaStall}</span>
                </label>
                <label className={styles.toggleRow} htmlFor={`${baseId}-f-outage`}>
                  <input
                    id={`${baseId}-f-outage`}
                    type="checkbox"
                    checked={config.faults.vlaLongOutage}
                    onChange={e =>
                      setConfig(prev => ({
                        ...prev,
                        faults: {...prev.faults, vlaLongOutage: e.target.checked},
                      }))
                    }
                  />
                  <span>{t.faultVlaLongOutage}</span>
                </label>
                <label className={styles.toggleRow} htmlFor={`${baseId}-f-nan`}>
                  <input
                    id={`${baseId}-f-nan`}
                    type="checkbox"
                    checked={config.faults.nanChunk}
                    onChange={e =>
                      setConfig(prev => ({
                        ...prev,
                        faults: {...prev.faults, nanChunk: e.target.checked},
                      }))
                    }
                  />
                  <span>{t.faultNanChunk}</span>
                </label>
              </div>

              <div className={styles.obsFaultGroup}>
                <span className={styles.miniLabel}>{t.obsFaultLabel}</span>
                <div
                  className={styles.segmentedRow}
                  role="group"
                  aria-label={t.obsFaultLabel}>
                  {OBS_FAULT_MODES.map(mode => (
                    <button
                      key={mode}
                      type="button"
                      className={`${styles.segBtn} ${mode === 'none' ? styles.segBtnSafe : ''}`}
                      aria-pressed={config.faults.obsFault === mode}
                      onClick={() =>
                        setConfig(prev => ({
                          ...prev,
                          faults: {...prev.faults, obsFault: mode},
                        }))
                      }>
                      {t.obsFaultOptions[mode]}
                    </button>
                  ))}
                </div>
              </div>

              <div className={styles.bypassBtnStack}>
                <button
                  type="button"
                  className={`${styles.actionBtn} ${styles.actionDanger}`}
                  onClick={() => handleTriggerBypass('safe_stop')}>
                  <ShieldAlert size={14} aria-hidden="true" />
                  {t.triggerSafeStop}
                </button>
                <button
                  type="button"
                  className={`${styles.actionBtn} ${styles.actionDanger}`}
                  onClick={() => handleTriggerBypass('estop')}>
                  <AlertOctagon size={14} aria-hidden="true" />
                  {t.triggerEstop}
                </button>
              </div>
            </div>

            {/* reset_estop panel */}
            <div className={styles.subDivider}>
              <h4 className={styles.panelTitle}>{t.resetPanelHeading}</h4>
              <div className={styles.textFieldRow}>
                <label className={styles.miniLabel} htmlFor={`${baseId}-rkey`}>
                  {t.resetKeyLabel}
                </label>
                <input
                  id={`${baseId}-rkey`}
                  type="text"
                  className={styles.textInput}
                  value={resetKeyInput}
                  onChange={e => setResetKeyInput(e.target.value)}
                />
              </div>
              <div className={styles.toggleList}>
                <label className={styles.toggleRow} htmlFor={`${baseId}-rack`}>
                  <input
                    id={`${baseId}-rack`}
                    type="checkbox"
                    checked={operatorAck}
                    onChange={e => setOperatorAck(e.target.checked)}
                  />
                  <span>{t.resetOperatorAckLabel}</span>
                </label>
                <label className={styles.toggleRow} htmlFor={`${baseId}-rclr`}>
                  <input
                    id={`${baseId}-rclr`}
                    type="checkbox"
                    checked={allFaultsCleared}
                    onChange={e => setAllFaultsCleared(e.target.checked)}
                  />
                  <span>{t.resetFaultsClearedLabel}</span>
                </label>
              </div>
              <div className={styles.bypassBtnStack}>
                <button
                  type="button"
                  className={styles.actionBtn}
                  onClick={handleSendResetEstop}>
                  {t.resetSendBtn}
                </button>
              </div>
              <p className={styles.inlineNote}>{t.resetNote}</p>
            </div>
          </div>

          {/* Right column: KPIs + synchronized SVG visualizations */}
          <div className={styles.viewportCol}>
            {/* L0-L3 proportion bar */}
            <div className={styles.ratioBarWrap}>
              <div className={styles.ratioBarHead}>
                <span>{t.kpiRatiosLabel}</span>
                <span className={styles.num}>
                  {result.transitions.length} {t.kpiTransitionsUnit}
                </span>
              </div>
              <div className={styles.ratioBar} aria-hidden="true">
                {SAFETY_STATE_ORDER.map(st => {
                  const pct = result.stateRatios[st] * 100;
                  if (pct <= 0) return null;
                  return (
                    <div
                      key={st}
                      className={styles[`seg_${st}`]}
                      style={{width: `${pct}%`}}
                    />
                  );
                })}
              </div>
              <div className={styles.ratioLegend}>
                {SAFETY_STATE_ORDER.map(st => (
                  <span key={st}>
                    <i className={`${styles.swatch} ${styles[`seg_${st}`]}`} />
                    {t.stateShort[st]}: <strong>{fmtPct(result.stateRatios[st])}</strong>
                  </span>
                ))}
              </div>
            </div>

            {/* KPI cards */}
            <dl className={styles.kpiGrid}>
              <div className={styles.kpiCard}>
                <dt>{t.kpiVlaLatencyLabel}</dt>
                <dd>
                  {fmt(result.vlaLatency.p50Ms, 0)} / {fmt(result.vlaLatency.p99Ms, 0)} /{' '}
                  {fmt(result.vlaLatency.maxMs, 0)} ms
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiJitterRatioLabel}</dt>
                <dd className={result.vlaLatency.jitterRatioP99P50 > 1.8 ? styles.valWarn : ''}>
                  {fmt(result.vlaLatency.jitterRatioP99P50, 2)}×
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiPdBudgetLabel}</dt>
                <dd className={!result.pdBudget.budgetOk ? styles.valDanger : ''}>
                  {fmt(result.pdBudget.wcMs, 2)} / {fmt(result.pdBudget.budgetLimitMs, 2)} ms
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiPdJitterLabel}</dt>
                <dd className={!result.pdBudget.jitterOk ? styles.valDanger : ''}>
                  {fmt(result.pdBudget.jitterMs, 2)} / {fmt(result.pdBudget.jMaxMs, 2)} ms
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiRtcMarginLabel}</dt>
                <dd className={result.maxDelayStepsD > marginHMinusS ? styles.valWarn : ''}>
                  {fmt(result.avgDelayStepsD, 1)} / {marginHMinusS} (s={result.sTrigger})
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiSpscLabel}</dt>
                <dd>
                  {result.spscSwapCount} / {result.bypassEventCount}
                </dd>
              </div>
            </dl>

            {/* Primary SVG #1: Tri-Rate Timeline */}
            <div className={styles.chartBlock}>
              <div className={styles.chartHeader}>
                <h4 className={styles.panelTitle}>
                  <Activity size={15} aria-hidden="true" />
                  {t.timelineHeading}
                </h4>
                <span
                  className={`${styles.tagPill} ${result.pdBudget.budgetOk && result.pdBudget.jitterOk ? styles.tagOk : styles.tagDanger}`}>
                  {result.pdBudget.budgetOk && result.pdBudget.jitterOk
                    ? t.budgetPassTag
                    : t.budgetFailTag}
                </span>
              </div>

              <div className={styles.svgFrame}>
                <svg
                  className={styles.timelineSvg}
                  viewBox={`0 0 ${VIEW_W} ${TL_H}`}
                  role="img"
                  aria-label={t.timelineAriaLabel}
                  onClick={handleTimelineClick}>
                  <defs>
                    <pattern
                      id={`${baseId}-vla-hatch`}
                      width="6"
                      height="6"
                      patternTransform="rotate(45 0 0)"
                      patternUnits="userSpaceOnUse">
                      <line
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="6"
                        className={styles.vlaHatchLine}
                      />
                    </pattern>
                    <pattern
                      id={`${baseId}-l3-hatch`}
                      width="7"
                      height="7"
                      patternTransform="rotate(-45 0 0)"
                      patternUnits="userSpaceOnUse">
                      <line
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="7"
                        className={styles.l3HatchLine}
                      />
                    </pattern>
                  </defs>

                  {/* Vertical time grid */}
                  {TIME_TICKS.map(sec => (
                    <g key={`tl-grid-${sec}`}>
                      <line
                        x1={tx(sec)}
                        y1={14}
                        x2={tx(sec)}
                        y2={TL_H - 22}
                        className={styles.gridLine}
                      />
                      <text
                        x={tx(sec)}
                        y={TL_H - 7}
                        textAnchor="middle"
                        className={styles.axisLabel}>
                        {sec}s
                      </text>
                    </g>
                  ))}

                  {/* Track 1: Agent 1 Hz */}
                  <rect
                    x={PAD_L}
                    y={18}
                    width={PLOT_W}
                    height={34}
                    rx="5"
                    className={styles.trackLaneBg}
                  />
                  <text x={PAD_L - 8} y={39} textAnchor="end" className={styles.trackLabel}>
                    {t.trackAgentLabel}
                  </text>
                  {result.agentEvents.map(ev => {
                    const x1 = tx(ev.tTriggerS);
                    const x2 = tx(ev.tDoneS);
                    if (ev.kind === 'dropped') {
                      return (
                        <g key={`ag-${ev.id}`}>
                          <line
                            x1={x1 - 5}
                            y1={30}
                            x2={x1 + 5}
                            y2={40}
                            className={styles.agentDropMark}
                          />
                          <line
                            x1={x1 + 5}
                            y1={30}
                            x2={x1 - 5}
                            y2={40}
                            className={styles.agentDropMark}
                          />
                        </g>
                      );
                    }
                    return (
                      <g key={`ag-${ev.id}`}>
                        <rect
                          x={x1}
                          y={26}
                          width={Math.max(4, x2 - x1)}
                          height={18}
                          rx="3"
                          className={
                            ev.kind === 'slow_plan'
                              ? styles.agentBarSlow
                              : styles.agentBar
                          }
                        />
                        {ev.completed && (
                          <circle cx={x2} cy={35} r="4.2" className={styles.agentDotOk} />
                        )}
                      </g>
                    );
                  })}

                  {/* Track 2: VLA 50 Hz + SPSC slots */}
                  <rect
                    x={PAD_L}
                    y={66}
                    width={PLOT_W}
                    height={46}
                    rx="5"
                    className={styles.trackLaneBg}
                  />
                  <text x={PAD_L - 8} y={93} textAnchor="end" className={styles.trackLabel}>
                    {t.trackVlaLabel}
                  </text>
                  {result.vlaJobs.map((job, idx) => {
                    const x1 = tx(job.tTriggerS);
                    const x2 = tx(job.tPublishS);
                    const w = Math.max(3, x2 - x1);
                    const rowOffset = (idx % 2) * 16;
                    const y = 72 + rowOffset;
                    const cls =
                      job.status === 'late'
                        ? styles.vlaBarLate
                        : job.status === 'ok'
                          ? styles.vlaBarOk
                          : styles.vlaBarFault;
                    return (
                      <g key={`vla-${job.id}`}>
                        <rect
                          x={x1}
                          y={y}
                          width={w}
                          height={12}
                          rx="2.5"
                          fill={
                            job.status === 'late'
                              ? `url(#${baseId}-vla-hatch)`
                              : undefined
                          }
                          className={cls}
                        />
                        {job.spscSwap && w >= 7 && (
                          <text
                            x={x2 - 2}
                            y={y + 9}
                            textAnchor="end"
                            className={styles.slotTickText}>
                            B{job.slotIdx}
                          </text>
                        )}
                      </g>
                    );
                  })}

                  {/* Track 3: PD 500 Hz state ribbon */}
                  <rect
                    x={PAD_L}
                    y={126}
                    width={PLOT_W}
                    height={36}
                    rx="5"
                    className={styles.trackLaneBg}
                  />
                  <text x={PAD_L - 8} y={148} textAnchor="end" className={styles.trackLabel}>
                    {t.trackPdLabel}
                  </text>
                  {result.pdBands.map((band, idx) => {
                    const x1 = tx(band.startS);
                    const x2 = tx(band.endS);
                    const w = Math.max(1.5, x2 - x1);
                    return (
                      <g key={`band-${idx}-${band.startS}`}>
                        <rect
                          x={x1}
                          y={128}
                          width={w}
                          height={32}
                          rx={idx === 0 || idx === result.pdBands.length - 1 ? 3 : 0}
                          className={styles[`band_${band.state}`]}
                        />
                        {band.state === 'L3_SAFE_DAMP_ESTOP' && (
                          <rect
                            x={x1}
                            y={128}
                            width={w}
                            height={32}
                            fill={`url(#${baseId}-l3-hatch)`}
                          />
                        )}
                        {w >= 24 && (
                          <text
                            x={x1 + w / 2}
                            y={147}
                            textAnchor="middle"
                            className={styles.bandLabel}>
                            {stateCodeShort(band.state)}
                          </text>
                        )}
                      </g>
                    );
                  })}

                  {/* Cursor playhead */}
                  <line
                    x1={cursorX}
                    y1={12}
                    x2={cursorX}
                    y2={TL_H - 22}
                    className={styles.cursorLine}
                  />
                  <polygon
                    points={`${cursorX - 5},12 ${cursorX + 5},12 ${cursorX},19`}
                    className={styles.cursorHandle}
                  />
                </svg>
              </div>

              <div className={styles.legendRow}>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchDot}`} />
                  {t.legendAgentOk}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchCross}`} />
                  {t.legendAgentDrop}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchVlaOk}`} />
                  {t.legendVlaOk}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchVlaLate}`} />
                  {t.legendVlaLate}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchVlaFault}`} />
                  {t.legendVlaFault}
                </span>
              </div>
              <p className={styles.svgHint}>{t.timelineHint}</p>
            </div>

            {/* Live Triple-Buffer SPSC 3-slot inspector */}
            <div className={styles.spscBox}>
              <div className={styles.spscHead}>
                <span>{t.spscHeading}</span>
                <span className={styles.num}>
                  NEW_FLAG={snap.newFlag ? '1' : '0'} · t={fmt(snap.tS, 3)} s
                </span>
              </div>
              <div className={styles.spscSlots}>
                {([0, 1, 2] as const).map(idx => {
                  const isRead = snap.readSlot === idx;
                  const isWrite = snap.writeSlot === idx;
                  const roleLabel = isRead
                    ? t.spscRoleRead
                    : isWrite
                      ? t.spscRoleWrite
                      : t.spscRoleReady;
                  const roleCls = isRead
                    ? styles.spscRead
                    : isWrite
                      ? styles.spscWrite
                      : styles.spscReady;
                  return (
                    <div key={idx} className={`${styles.spscSlot} ${roleCls}`}>
                      <strong>buf[{idx}]</strong>
                      <span>{roleLabel}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Secondary SVG #2: Remaining Action Chunk Steps */}
            <div className={styles.chartBlock}>
              <div className={styles.chartHeader}>
                <h4 className={styles.panelTitle}>{t.bufferHeading}</h4>
                <span className={styles.num}>
                  min={result.minRemainingSteps} / max_age={fmt(result.maxChunkObsAgeMs, 0)} ms
                </span>
              </div>
              <div className={styles.svgFrame}>
                <svg
                  className={styles.plotSvg}
                  viewBox={`0 0 ${VIEW_W} ${BUF_H}`}
                  role="img"
                  aria-label={t.bufferAriaLabel}>
                  {result.pdBands.map((band, idx) => {
                    if (band.state === 'L2_VLA_UNDERRUN') {
                      return (
                        <rect
                          key={`bs-${idx}`}
                          x={tx(band.startS)}
                          y={bufTop}
                          width={Math.max(1, tx(band.endS) - tx(band.startS))}
                          height={bufBot - bufTop}
                          className={styles.underrunShade}
                        />
                      );
                    }
                    if (band.state === 'L3_SAFE_DAMP_ESTOP') {
                      return (
                        <rect
                          key={`bs-${idx}`}
                          x={tx(band.startS)}
                          y={bufTop}
                          width={Math.max(1, tx(band.endS) - tx(band.startS))}
                          height={bufBot - bufTop}
                          className={styles.estopShade}
                        />
                      );
                    }
                    return null;
                  })}
                  {TIME_TICKS.map(sec => (
                    <line
                      key={`bg-${sec}`}
                      x1={tx(sec)}
                      y1={bufTop}
                      x2={tx(sec)}
                      y2={bufBot}
                      className={styles.gridLine}
                    />
                  ))}
                  <line
                    x1={PAD_L}
                    y1={bufY(result.sTrigger)}
                    x2={VIEW_W - PAD_R}
                    y2={bufY(result.sTrigger)}
                    className={styles.threshLine}
                  />
                  <line
                    x1={PAD_L}
                    y1={bufBot}
                    x2={VIEW_W - PAD_R}
                    y2={bufBot}
                    className={styles.dangerLine}
                  />
                  <polygon points={bufAreaPoints} className={styles.bufArea} />
                  <polyline points={bufPoints} className={styles.bufLine} />
                  <line
                    x1={cursorX}
                    y1={bufTop}
                    x2={cursorX}
                    y2={bufBot}
                    className={styles.cursorLine}
                  />
                  <text x={PAD_L - 8} y={bufTop + 4} textAnchor="end" className={styles.axisLabel}>
                    {H}
                  </text>
                  <text
                    x={PAD_L - 8}
                    y={bufY(result.sTrigger) + 3}
                    textAnchor="end"
                    className={styles.axisLabel}>
                    s={result.sTrigger}
                  </text>
                  <text x={PAD_L - 8} y={bufBot + 3} textAnchor="end" className={styles.axisLabel}>
                    0
                  </text>
                </svg>
              </div>
            </div>

            {/* Secondary SVG #3: q / dq / Kp / Kd Takeover Curves */}
            <div className={styles.chartBlock}>
              <div className={styles.chartHeader}>
                <h4 className={styles.panelTitle}>{t.curvesHeading}</h4>
                <div className={styles.legendRow}>
                  <span>{t.legendQRef}</span>
                  <span>{t.legendQCmd}</span>
                  <span>{t.legendKp}</span>
                  <span>{t.legendKd}</span>
                </div>
              </div>
              <div className={styles.svgFrame}>
                <svg
                  className={styles.plotSvg}
                  viewBox={`0 0 ${VIEW_W} ${CURVES_H}`}
                  role="img"
                  aria-label={t.curvesAriaLabel}>
                  {/* Shade L2/L3 across all 3 sub-plots */}
                  {result.pdBands.map((band, idx) => {
                    if (band.state === 'L2_VLA_UNDERRUN') {
                      return (
                        <rect
                          key={`cs-${idx}`}
                          x={tx(band.startS)}
                          y={qTop}
                          width={Math.max(1, tx(band.endS) - tx(band.startS))}
                          height={gBot - qTop}
                          className={styles.underrunShade}
                        />
                      );
                    }
                    if (band.state === 'L3_SAFE_DAMP_ESTOP') {
                      return (
                        <rect
                          key={`cs-${idx}`}
                          x={tx(band.startS)}
                          y={qTop}
                          width={Math.max(1, tx(band.endS) - tx(band.startS))}
                          height={gBot - qTop}
                          className={styles.estopShade}
                        />
                      );
                    }
                    return null;
                  })}

                  {/* Time grid */}
                  {TIME_TICKS.map(sec => (
                    <g key={`cg-${sec}`}>
                      <line
                        x1={tx(sec)}
                        y1={qTop}
                        x2={tx(sec)}
                        y2={gBot}
                        className={styles.gridLine}
                      />
                      <text
                        x={tx(sec)}
                        y={CURVES_H - 6}
                        textAnchor="middle"
                        className={styles.axisLabel}>
                        {sec}s
                      </text>
                    </g>
                  ))}

                  {/* Sub-plot A: q_ref vs q_cmd */}
                  <text x={PAD_L - 8} y={qTop + 6} textAnchor="end" className={styles.subPlotTitle}>
                    q (rad)
                  </text>
                  <line x1={PAD_L} y1={qY(0)} x2={VIEW_W - PAD_R} y2={qY(0)} className={styles.zeroLine} />
                  <polyline points={qRefPts} className={styles.curveRef} />
                  <polyline points={qCmdPts} className={styles.curveCmd} />
                  <text x={PAD_L - 8} y={qY(0.6) + 3} textAnchor="end" className={styles.axisLabel}>
                    +0.6
                  </text>
                  <text x={PAD_L - 8} y={qY(-0.6) + 3} textAnchor="end" className={styles.axisLabel}>
                    -0.6
                  </text>

                  {/* Sub-plot B: dq_cmd */}
                  <text x={PAD_L - 8} y={vTop + 4} textAnchor="end" className={styles.subPlotTitle}>
                    dq (rad/s)
                  </text>
                  <line x1={PAD_L} y1={vY(0)} x2={VIEW_W - PAD_R} y2={vY(0)} className={styles.zeroLine} />
                  <line x1={PAD_L} y1={vY(2.0)} x2={VIEW_W - PAD_R} y2={vY(2.0)} className={styles.limitLine} />
                  <line x1={PAD_L} y1={vY(-2.0)} x2={VIEW_W - PAD_R} y2={vY(-2.0)} className={styles.limitLine} />
                  <line x1={PAD_L} y1={vY(1.0)} x2={VIEW_W - PAD_R} y2={vY(1.0)} className={styles.limitLineL1} />
                  <line x1={PAD_L} y1={vY(-1.0)} x2={VIEW_W - PAD_R} y2={vY(-1.0)} className={styles.limitLineL1} />
                  <polyline points={vCmdPts} className={styles.curveVel} />
                  <text x={PAD_L - 8} y={vY(2.0) + 3} textAnchor="end" className={styles.axisLabel}>
                    +2.0
                  </text>
                  <text x={PAD_L - 8} y={vY(1.0) + 3} textAnchor="end" className={styles.axisLabel}>
                    +1.0
                  </text>
                  <text x={PAD_L - 8} y={vY(-2.0) + 3} textAnchor="end" className={styles.axisLabel}>
                    -2.0
                  </text>

                  {/* Sub-plot C: kp_scale & kd_scale */}
                  <text x={PAD_L - 8} y={gTop + 4} textAnchor="end" className={styles.subPlotTitle}>
                    kp / kd
                  </text>
                  <line x1={PAD_L} y1={gY(1.0)} x2={VIEW_W - PAD_R} y2={gY(1.0)} className={styles.limitLine} />
                  <polyline points={kpPts} className={styles.curveKp} />
                  <polyline points={kdPts} className={styles.curveKd} />
                  <text x={PAD_L - 8} y={gY(1.5) + 3} textAnchor="end" className={styles.axisLabel}>
                    1.5
                  </text>
                  <text x={PAD_L - 8} y={gY(1.0) + 3} textAnchor="end" className={styles.axisLabel}>
                    1.0
                  </text>
                  <text x={PAD_L - 8} y={gY(0) + 3} textAnchor="end" className={styles.axisLabel}>
                    0.0
                  </text>

                  {/* Synchronized cursor */}
                  <line
                    x1={cursorX}
                    y1={qTop}
                    x2={cursorX}
                    y2={gBot}
                    className={styles.cursorLine}
                  />
                </svg>
              </div>
            </div>

            {/* Keyboard-accessible cursor scrubber + live snapshot readout */}
            <div className={styles.scrubberRow} aria-live="polite" aria-atomic="true">
              <div className={styles.sliderHead}>
                <label htmlFor={`${baseId}-cursor`}>{t.cursorLabel}</label>
                <span className={styles.sliderValue}>{fmt(snap.tS, 3)} s</span>
              </div>
              <input
                id={`${baseId}-cursor`}
                type="range"
                min="0"
                max={SIM_DURATION_S}
                step="0.02"
                value={cursorS}
                onChange={e => {
                  setPlaying(false);
                  setCursorS(Number.parseFloat(e.target.value));
                }}
              />
              <dl className={styles.snapGrid}>
                <div>
                  <dt>{t.snapTime}</dt>
                  <dd>{fmt(snap.tS, 3)} s</dd>
                </div>
                <div>
                  <dt>{t.snapState}</dt>
                  <dd>{t.stateShort[snap.state]}</dd>
                </div>
                <div>
                  <dt>{t.snapPosVel}</dt>
                  <dd>
                    {fmt(snap.qCmd, 3)} / {fmt(snap.dqCmd, 2)}
                  </dd>
                </div>
                <div>
                  <dt>{t.snapGains}</dt>
                  <dd>
                    {fmt(snap.kpScale, 1)} / {fmt(snap.kdScale, 1)}
                  </dd>
                </div>
                <div>
                  <dt>{t.snapBuffer}</dt>
                  <dd>
                    {snap.remainingSteps} / {H}
                  </dd>
                </div>
                <div>
                  <dt>{t.snapAges}</dt>
                  <dd>
                    {snap.obsAgeMs === null ? t.invalidBadge : `${fmt(snap.obsAgeMs, 0)}`} /{' '}
                    {snap.chunkObsAgeMs === null ? '-' : `${fmt(snap.chunkObsAgeMs, 0)}`} ms /{' '}
                    {snap.agentAgeS === null ? '-' : `${fmt(snap.agentAgeS, 2)} s`}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>

        {/* Auditable State Transition Log */}
        <section className={styles.logSection}>
          <h4 className={styles.panelTitle}>{t.transitionsHeading}</h4>
          {result.transitions.length === 0 ? (
            <p className={styles.logEmpty}>{t.transitionsEmpty}</p>
          ) : (
            <div
              className={styles.logScroll}
              tabIndex={0}
              role="region"
              aria-label={t.transitionsHeading}>
              <table className={styles.logTable}>
                <thead>
                  <tr>
                    <th>{t.colIdx}</th>
                    <th>{t.colTime}</th>
                    <th>{t.colTransition}</th>
                    <th>{t.colReason}</th>
                    <th>{t.colBypass}</th>
                    <th>{t.colGains}</th>
                    <th>{t.colAges}</th>
                    <th>{t.colRem}</th>
                  </tr>
                </thead>
                <tbody>
                  {result.transitions.map(row => (
                    <tr key={`${row.index}-${row.timeS}-${row.toState}`}>
                      <td className={styles.num}>{row.index}</td>
                      <td className={styles.num}>{fmt(row.timeS, 3)}</td>
                      <td>
                        <span className={`${styles.stateTag} ${styles[`badge_${row.fromState}`]}`}>
                          {stateCodeShort(row.fromState)}
                        </span>{' '}
                        →{' '}
                        <span className={`${styles.stateTag} ${styles[`badge_${row.toState}`]}`}>
                          {stateCodeShort(row.toState)}
                        </span>
                      </td>
                      <td className={styles.monoText}>{row.reason}</td>
                      <td className={`${styles.monoText} ${row.bypassThrottle ? styles.valDanger : ''}`}>
                        {row.bypassThrottle ? t.boolTrue : t.boolFalse}
                      </td>
                      <td className={styles.num}>
                        {fmt(row.kpScale, 1)} / {fmt(row.kdScale, 1)}
                      </td>
                      <td className={styles.num}>
                        {row.obsAgeMs === null ? 'fail-closed' : fmt(row.obsAgeMs, 0)} /{' '}
                        {row.chunkObsAgeMs === null ? '-' : fmt(row.chunkObsAgeMs, 0)}
                      </td>
                      <td className={styles.num}>{row.remainingSteps}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* reset_estop Receipt Audit Log */}
        <section className={styles.logSection}>
          <h4 className={styles.panelTitle}>{t.resetLogHeading}</h4>
          {result.resetReceipts.length === 0 ? (
            <p className={styles.logEmpty}>{t.resetLogEmpty}</p>
          ) : (
            <div
              className={styles.logScroll}
              tabIndex={0}
              role="region"
              aria-label={t.resetLogHeading}>
              <table className={styles.logTable}>
                <thead>
                  <tr>
                    <th>{t.colIdx}</th>
                    <th>{t.colTime}</th>
                    <th>{t.colKey}</th>
                    <th>{t.colAck}</th>
                    <th>{t.colCleared}</th>
                    <th>{t.colAccepted}</th>
                    <th>{t.colReplayed}</th>
                    <th>{t.colCachedState}</th>
                    <th>{t.colLiveState}</th>
                    <th>{t.colReason}</th>
                  </tr>
                </thead>
                <tbody>
                  {result.resetReceipts.map(row => (
                    <tr key={`${row.index}-${row.atS}-${row.idempotencyKey}`}>
                      <td className={styles.num}>{row.index}</td>
                      <td className={styles.num}>{fmt(row.atS, 3)}</td>
                      <td className={styles.monoText}>{row.idempotencyKey || '""'}</td>
                      <td className={styles.monoText}>
                        {row.operatorAckStrictTrue ? t.boolTrue : t.boolFalse}
                      </td>
                      <td className={styles.monoText}>
                        {row.allFaultsClearedStrictTrue ? t.boolTrue : t.boolFalse}
                      </td>
                      <td className={`${styles.monoText} ${row.accepted ? '' : styles.valDanger}`}>
                        {row.accepted ? t.boolTrue : t.boolFalse}
                      </td>
                      <td className={`${styles.monoText} ${row.replayed ? styles.valWarn : ''}`}>
                        {row.replayed ? t.boolTrue : t.boolFalse}
                      </td>
                      <td>
                        <span className={`${styles.stateTag} ${styles[`badge_${row.cachedStateAfter}`]}`}>
                          {stateCodeShort(row.cachedStateAfter)}
                        </span>
                      </td>
                      <td>
                        <span className={`${styles.stateTag} ${styles[`badge_${row.liveStateAfter}`]}`}>
                          {stateCodeShort(row.liveStateAfter)}
                        </span>
                      </td>
                      <td className={styles.monoText}>{row.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </figure>
  );
}
