import React, {useEffect, useId, useMemo, useState} from 'react';
import {
  AlertOctagon,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Sliders,
  TrendingDown,
} from 'lucide-react';
import {rekepPlaygroundText} from './messages';
import {
  DEFAULT_BOUNDS,
  KP_BODY,
  KP_SPOUT,
  KP_TOP,
  PRESET_ORDER,
  STATUS_CONVERGED,
  createPresetParams,
  propagateAttachedKeypoints,
  runPresetScenario,
  type ConstraintResidual,
  type PathSolveResult,
  type PlaygroundParams,
  type Pose2D,
  type PresetId,
} from './simulation';
import styles from './styles.module.css';

// SVG #1: 2D SE(2) workspace scene (isotropic scale)
const SCENE_W = 640;
const SCENE_H = 360;
const SCENE_PAD_L = 48;
const SCENE_PAD_R = 26;
const SCENE_PAD_T = 24;
const SCENE_PAD_B = 34;

// SVG #2 & #3: Cost curve and residual bar chart
const SUB_W = 360;
const SUB_H = 216;
const COST_PAD_L = 52;
const COST_PAD_R = 16;
const COST_PAD_T = 22;
const COST_PAD_B = 32;

const RES_PAD_L = 132;
const RES_PAD_R = 46;
const RES_PAD_T = 24;
const RES_PAD_B = 30;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(Math.max(v, lo), hi);
}

function fmt(v: number | null | undefined, digits = 4): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(digits);
}

function fmtSci(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toExponential(2);
}

/** Estimates SVG pill badge width for 9px monospace labels across CJK and Latin glyphs. */
function estimateSvgPillWidth(label: string): number {
  let w = 0;
  for (const ch of label) {
    const code = ch.charCodeAt(0);
    // CJK wide glyphs are ~9.0-9.6px at 9px; monospace ASCII/subscripts are ~5.45px (buffered for bold).
    w += code > 0x2e7f ? 9.8 : 5.8;
  }
  return Math.max(44, Math.ceil(w + 16));
}

function clampPillCenterX(cx: number, pillW: number): number {
  const half = pillW * 0.5;
  return clamp(cx, SCENE_PAD_L + half + 2, SCENE_W - SCENE_PAD_R - half - 2);
}

function clampPillCenterY(cy: number, pillH = 18): number {
  const half = pillH * 0.5;
  return clamp(cy, SCENE_PAD_T + half + 2, SCENE_H - SCENE_PAD_B - half - 2);
}

function shortConstraintName(name: string): string {
  if (name.length <= 20) return name;
  return `${name.slice(0, 18)}…`;
}

export default function RekepConstraintPlayground(): React.JSX.Element {
  const t = rekepPlaygroundText();
  const baseId = useId().replace(/:/g, '');
  const diagPanelId = `${baseId}-diag-panel`;

  const [preset, setPreset] = useState<PresetId>('detour');
  const [params, setParams] = useState<PlaygroundParams>(() =>
    createPresetParams('detour'),
  );
  const [stageView, setStageView] = useState<'path' | 'subgoal'>('path');
  const [pathScheme, setPathScheme] = useState<'multi_init' | 'straight_only'>(
    'multi_init',
  );
  const [snapIdx, setSnapIdx] = useState<number>(999);
  const [playing, setPlaying] = useState<boolean>(false);
  const [selectedWpIdx, setSelectedWpIdx] = useState<number | null>(null);
  const [diagOpen, setDiagOpen] = useState<boolean>(false);

  const scene = useMemo(() => runPresetScenario(params), [params]);

  const effectiveStage: 'path' | 'subgoal' =
    scene.hasPathStage && scene.multiInitPath !== null ? stageView : 'subgoal';

  const activePath: PathSolveResult | null =
    effectiveStage === 'path'
      ? pathScheme === 'straight_only'
        ? scene.straightOnlyPath
        : scene.multiInitPath
      : null;

  const totalSnapshots =
    effectiveStage === 'path'
      ? activePath?.snapshots.length ?? 0
      : scene.subgoal.snapshots.length;
  const maxSnapIdx = Math.max(0, totalSnapshots - 1);
  const safeSnapIdx = clamp(snapIdx, 0, maxSnapIdx);

  const currentPathSnap =
    effectiveStage === 'path' && activePath
      ? activePath.snapshots[safeSnapIdx] ?? null
      : null;
  const currentSubSnap =
    effectiveStage === 'subgoal'
      ? scene.subgoal.snapshots[safeSnapIdx] ?? null
      : null;

  useEffect(() => {
    setSnapIdx(maxSnapIdx);
  }, [maxSnapIdx, preset, stageView, pathScheme, params.enableMidpointConstraints]);

  useEffect(() => {
    if (!playing) return;
    if (totalSnapshots <= 1) {
      setPlaying(false);
      return;
    }
    const timer = window.setInterval(() => {
      setSnapIdx(prev => {
        if (prev >= maxSnapIdx) {
          setPlaying(false);
          return maxSnapIdx;
        }
        return prev + 1;
      });
    }, 260);
    return () => window.clearInterval(timer);
  }, [playing, maxSnapIdx, totalSnapshots]);

  const handleSelectPreset = (nextPreset: PresetId) => {
    setPlaying(false);
    setSelectedWpIdx(null);
    setPreset(nextPreset);
    setParams(createPresetParams(nextPreset));
    setPathScheme('multi_init');
    setStageView(
      nextPreset === 'nominal' || nextPreset === 'detour' ? 'path' : 'subgoal',
    );
  };

  const handleReset = () => {
    handleSelectPreset(preset);
  };

  const handleTogglePlay = () => {
    if (totalSnapshots <= 1) return;
    if (!playing && safeSnapIdx >= maxSnapIdx) {
      setSnapIdx(0);
    }
    setPlaying(prev => !prev);
  };

  const handlePrev = () => {
    setPlaying(false);
    setSnapIdx(prev => Math.max(0, prev - 1));
  };

  const handleNext = () => {
    setPlaying(false);
    setSnapIdx(prev => Math.min(maxSnapIdx, prev + 1));
  };

  const updateParam = <K extends keyof PlaygroundParams>(
    key: K,
    value: PlaygroundParams[K],
  ) => {
    setPlaying(false);
    setSnapIdx(999);
    setParams(prev => ({...prev, [key]: value}));
  };

  // Active overall status & safety verdict
  const activeStatus =
    effectiveStage === 'path' && activePath
      ? activePath.status
      : scene.subgoal.status;
  const activeSafe =
    effectiveStage === 'path' && activePath
      ? activePath.safeToExecute
      : scene.subgoal.safeToExecute;
  const activeConflicts: readonly ConstraintResidual[] =
    effectiveStage === 'path' && activePath
      ? activePath.conflictingConstraints
      : scene.subgoal.conflictingConstraints;
  const activeReason =
    effectiveStage === 'path' && activePath
      ? activePath.reason
      : scene.subgoal.reason;
  const activeMaxViol =
    effectiveStage === 'path' && activePath
      ? activePath.maxHardViolation
      : scene.subgoal.maxHardViolation;
  const activeIters =
    effectiveStage === 'path' && activePath
      ? activePath.iterations
      : scene.subgoal.iterations;
  const activeObjSnap =
    currentPathSnap?.objective ?? currentSubSnap?.objective ?? null;
  const activeLamSnap =
    currentPathSnap?.lmLambda ??
    currentSubSnap?.lmLambda ??
    scene.subgoal.lmLambdaFinal;
  const activeIterNum = currentPathSnap?.iter ?? currentSubSnap?.iter ?? 0;

  const badgeCls =
    activeStatus === STATUS_CONVERGED
      ? styles.badgeSuccess
      : activeStatus === 'MAX_ITER_EXCEEDED'
        ? styles.badgeWarn
        : styles.badgeDanger;

  // =========================================================================
  // SVG #1 coordinate mapping (isotropic scale inside DEFAULT_BOUNDS)
  // =========================================================================
  const plotW = SCENE_W - SCENE_PAD_L - SCENE_PAD_R;
  const plotH = SCENE_H - SCENE_PAD_T - SCENE_PAD_B;
  const worldSpanX = DEFAULT_BOUNDS.xMax - DEFAULT_BOUNDS.xMin; // 1.00
  const worldSpanY = DEFAULT_BOUNDS.yMax - DEFAULT_BOUNDS.yMin; // 0.65
  const pxPerM = Math.min(plotW / worldSpanX, plotH / worldSpanY);
  const drawW = worldSpanX * pxPerM;
  const drawH = worldSpanY * pxPerM;
  const offX = SCENE_PAD_L + (plotW - drawW) * 0.5;
  const offY = SCENE_PAD_T + (plotH - drawH) * 0.5;

  const wx = (x: number) => offX + (x - DEFAULT_BOUNDS.xMin) * pxPerM;
  const wy = (y: number) => offY + drawH - (y - DEFAULT_BOUNDS.yMin) * pxPerM;

  const xTicks = [-0.1, 0.0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
  const yTicks = [0.0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6];

  const renderTeapot = (
    pose: Pose2D,
    rodCls: string,
    dotCls: string,
    keyPrefix: string,
  ) => {
    const kp = propagateAttachedKeypoints(
      scene.kp0,
      scene.start,
      pose,
      [KP_BODY, KP_SPOUT, KP_TOP],
    );
    const [bx, by] = kp[KP_BODY];
    const [sx, sy] = kp[KP_SPOUT];
    const [tx, ty] = kp[KP_TOP];
    return (
      <g key={keyPrefix}>
        <line x1={wx(bx)} y1={wy(by)} x2={wx(sx)} y2={wy(sy)} className={rodCls} />
        <line x1={wx(bx)} y1={wy(by)} x2={wx(tx)} y2={wy(ty)} className={rodCls} />
        <circle cx={wx(bx)} cy={wy(by)} r={4.2} className={dotCls} />
        <circle cx={wx(sx)} cy={wy(sy)} r={3.0} className={dotCls} />
        <circle cx={wx(tx)} cy={wy(ty)} r={2.5} className={dotCls} />
      </g>
    );
  };

  // Current displayed path nodes (snapshot or fallback diagnostic)
  const displayNodes: readonly Pose2D[] =
    effectiveStage === 'path' && currentPathSnap
      ? currentPathSnap.nodes
      : [];
  const pathPolylinePts = displayNodes
    .map(p => `${wx(p.x).toFixed(1)},${wy(p.y).toFixed(1)}`)
    .join(' ');

  const displayViolPts =
    effectiveStage === 'path' && currentPathSnap
      ? currentPathSnap.subsampleViolations
      : [];
  const violatingSegs = new Set(displayViolPts.map(v => v.segIndex));

  const inspectedWp =
    selectedWpIdx !== null && selectedWpIdx >= 0 && selectedWpIdx < displayNodes.length
      ? {idx: selectedWpIdx, pose: displayNodes[selectedWpIdx]}
      : null;

  // Displayed subgoal teapot (when in subgoal view)
  const displaySubPose =
    effectiveStage === 'subgoal'
      ? currentSubSnap?.pose ?? scene.subgoal.diagnosticPose
      : scene.subgoal.pose;

  // Obstacle SVG pill placement (kept away from path arc & borders)
  const obsPillLabel = scene.requiredClearanceM !== null
    ? t.svgTagObstacle.replace('{req}', scene.requiredClearanceM.toFixed(3))
    : '';
  const obsPillW = estimateSvgPillWidth(obsPillLabel);
  const obsPillPos = useMemo(() => {
    if (!scene.obstacleCenter || scene.requiredClearanceM === null) return null;
    const [ox, oy] = scene.obstacleCenter;
    const rPx = scene.requiredClearanceM * pxPerM;
    const placeAbove =
      preset === 'conflict-obstacle' || oy - scene.requiredClearanceM < 0.08;
    const rawX =
      preset === 'conflict-obstacle' ? wx(ox) + 28 : wx(ox);
    const rawY = placeAbove ? wy(oy) - rPx - 14 : wy(oy) + rPx + 14;
    return {
      x: clampPillCenterX(rawX, obsPillW),
      y: clampPillCenterY(rawY),
      w: obsPillW,
    };
  }, [scene.obstacleCenter, scene.requiredClearanceM, pxPerM, preset, obsPillW]);

  const startPillW = estimateSvgPillWidth(t.svgTagStart);
  const startPillX = clampPillCenterX(
    preset === 'nominal'
      ? wx(scene.start.x) - startPillW * 0.5 + 4
      : wx(scene.start.x),
    startPillW,
  );
  const startPillY = clampPillCenterY(
    preset === 'conflict-contradiction'
      ? wy(scene.start.y) + 42
      : wy(scene.start.y) + 22,
  );

  const cupPrimaryLabel =
    preset === 'conflict-contradiction' ? t.svgTagCupLeft : t.svgTagCup;
  const cupPrimaryPillW = estimateSvgPillWidth(cupPrimaryLabel);
  const cupPrimaryPillX = clampPillCenterX(
    preset === 'conflict-contradiction'
      ? wx(scene.cupPrimary[0]) - 12
      : wx(scene.cupPrimary[0]),
    cupPrimaryPillW,
  );
  const cupPrimaryPillY = clampPillCenterY(
    preset === 'conflict-obstacle'
      ? wy(scene.cupPrimary[1]) + (scene.requiredClearanceM ?? 0.1) * pxPerM + 22
      : wy(scene.cupPrimary[1]) + 22,
  );

  const cupSecondaryPillW = estimateSvgPillWidth(t.svgTagCupRight);
  const cupSecondaryPillX = scene.cupSecondary
    ? clampPillCenterX(wx(scene.cupSecondary[0]) + 12, cupSecondaryPillW)
    : 0;
  const cupSecondaryPillY = scene.cupSecondary
    ? clampPillCenterY(wy(scene.cupSecondary[1]) + 22)
    : 0;

  const goalPillLabel =
    activeSafe ? t.svgTagGoal : t.svgTagDiagnostic;
  const goalPillW = estimateSvgPillWidth(goalPillLabel);
  const goalPoseForBadge =
    effectiveStage === 'path' && displayNodes.length > 0
      ? displayNodes[displayNodes.length - 1]
      : displaySubPose;
  const goalPillX = goalPoseForBadge
    ? clampPillCenterX(
        preset === 'conflict-obstacle'
          ? wx(goalPoseForBadge.x) - 52
          : wx(goalPoseForBadge.x),
        goalPillW,
      )
    : 0;
  const goalPillY = goalPoseForBadge
    ? clampPillCenterY(
        preset === 'conflict-obstacle'
          ? wy(goalPoseForBadge.y) - 62
          : wy(goalPoseForBadge.y) - 76,
      )
    : 0;

  const tunnelPillLabel = t.svgTagTunnel.replace(
    '{count}',
    String(displayViolPts.length),
  );
  const tunnelPillW = estimateSvgPillWidth(tunnelPillLabel);

  // =========================================================================
  // SVG #2: Objective convergence curve (log10 scale)
  // =========================================================================
  const costSeries =
    effectiveStage === 'path'
      ? activePath?.snapshots.map(s => s.objective) ?? []
      : scene.subgoal.snapshots.map(s => s.objective);
  const logFloor = -10;
  const costLogs = costSeries.map(v =>
    Math.max(logFloor, Math.log10(Math.max(v, 1e-12))),
  );
  const logMin = costLogs.length > 0 ? Math.floor(Math.min(...costLogs) - 0.4) : -6;
  const logMax = costLogs.length > 0 ? Math.ceil(Math.max(...costLogs) + 0.4) : -1;
  const logSpan = Math.max(1, logMax - logMin);
  const costPlotW = SUB_W - COST_PAD_L - COST_PAD_R;
  const costPlotH = SUB_H - COST_PAD_T - COST_PAD_B;
  const cxCost = (idx: number) =>
    COST_PAD_L +
    (costSeries.length <= 1 ? costPlotW * 0.5 : (idx / (costSeries.length - 1)) * costPlotW);
  const cyCost = (val: number) => {
    const lv = Math.max(logFloor, Math.log10(Math.max(val, 1e-12)));
    return COST_PAD_T + costPlotH - ((lv - logMin) / logSpan) * costPlotH;
  };
  const costPolyline = costSeries
    .map((v, i) => `${cxCost(i).toFixed(1)},${cyCost(v).toFixed(1)}`)
    .join(' ');
  const costTicks: number[] = [];
  for (let p = logMin; p <= logMax; p++) costTicks.push(p);

  // =========================================================================
  // SVG #3: Residual bar chart (with eps_feas = 1e-3 threshold)
  // =========================================================================
  const currentResiduals: readonly ConstraintResidual[] =
    effectiveStage === 'path'
      ? currentPathSnap?.residualsWorstByName ?? activePath?.worstResidualsByName ?? []
      : currentSubSnap?.residuals ?? scene.subgoal.residuals;

  const epsFeas = scene.config.epsFeas;
  const resMinVal = Math.min(
    -0.02,
    ...currentResiduals.map(r => r.residual),
  );
  const resMaxVal = Math.max(
    epsFeas * 3.0,
    ...currentResiduals.map(r => r.residual),
  );
  const rPad = (resMaxVal - resMinVal) * 0.1;
  const rLo = resMinVal - rPad * 0.35;
  const rHi = resMaxVal + rPad;
  const resPlotW = SUB_W - RES_PAD_L - RES_PAD_R;
  const resPlotH = SUB_H - RES_PAD_T - RES_PAD_B;
  const rxVal = (v: number) =>
    RES_PAD_L + ((clamp(v, rLo, rHi) - rLo) / Math.max(1e-9, rHi - rLo)) * resPlotW;
  const xZero = rxVal(0);
  const xEps = rxVal(epsFeas);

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
            className={`${styles.stateBadge} ${badgeCls}`}
            role="status"
            aria-live="polite">
            {activeSafe ? (
              <ShieldCheck size={15} aria-hidden="true" />
            ) : (
              <AlertOctagon size={15} aria-hidden="true" />
            )}
            {t.statusLabels[activeStatus]}
          </span>
        </div>
      </figcaption>

      <div className={styles.interactiveBody} data-markdown-exclude>
        {/* Presets & Transport */}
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
                disabled={totalSnapshots <= 1}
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
                disabled={safeSnapIdx <= 0}
                onClick={handlePrev}>
                <SkipBack size={15} aria-hidden="true" />
                {t.prevStep}
              </button>
              <button
                type="button"
                className={styles.actionBtn}
                disabled={safeSnapIdx >= maxSnapIdx}
                onClick={handleNext}>
                <SkipForward size={15} aria-hidden="true" />
                {t.nextStep}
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
            aria-label={t.presetsLabel}>
            {PRESET_ORDER.map(id => (
              <button
                key={id}
                type="button"
                className={styles.presetBtn}
                aria-pressed={preset === id}
                onClick={() => handleSelectPreset(id)}>
                {t.presets[id]}
              </button>
            ))}
          </div>
          <p className={styles.presetHint}>{t.presetHints[preset]}</p>
        </section>

        {/* Main 2-column Workspace */}
        <div className={styles.workspaceGrid}>
          {/* Controls Column */}
          <div className={styles.controlsCol}>
            <h4 className={styles.panelTitle}>
              <Sliders size={15} aria-hidden="true" />
              {t.paramsHeading}
            </h4>

            {scene.hasPathStage && (
              <>
                <div className={styles.controlGroup}>
                  <span className={styles.miniLabel}>{t.stageLabel}</span>
                  <div
                    className={styles.segmentedRow2}
                    role="group"
                    aria-label={t.stageLabel}>
                    <button
                      type="button"
                      className={styles.segBtn}
                      aria-pressed={effectiveStage === 'path'}
                      disabled={scene.multiInitPath === null}
                      onClick={() => {
                        setPlaying(false);
                        setSelectedWpIdx(null);
                        setStageView('path');
                      }}>
                      {t.stagePath}
                    </button>
                    <button
                      type="button"
                      className={styles.segBtn}
                      aria-pressed={effectiveStage === 'subgoal'}
                      onClick={() => {
                        setPlaying(false);
                        setSelectedWpIdx(null);
                        setStageView('subgoal');
                      }}>
                      {t.stageSubgoal}
                    </button>
                  </div>
                </div>

                <div className={styles.controlGroup}>
                  <span className={styles.miniLabel}>{t.candidateLabel}</span>
                  <div
                    className={styles.segmentedRow2}
                    role="group"
                    aria-label={t.candidateLabel}>
                    <button
                      type="button"
                      className={styles.segBtn}
                      aria-pressed={pathScheme === 'multi_init'}
                      disabled={effectiveStage !== 'path'}
                      onClick={() => {
                        setPlaying(false);
                        setPathScheme('multi_init');
                      }}>
                      {t.candidateMultiInit}
                    </button>
                    <button
                      type="button"
                      className={styles.segBtn}
                      aria-pressed={pathScheme === 'straight_only'}
                      disabled={effectiveStage !== 'path'}
                      onClick={() => {
                        setPlaying(false);
                        setPathScheme('straight_only');
                      }}>
                      {t.candidateStraightOnly}
                    </button>
                  </div>
                </div>
              </>
            )}

            {!scene.hasObstacleConstraint && (
              <p className={styles.disabledNote}>{t.obstacleDisabledNote}</p>
            )}

            <div className={styles.sliderList}>
              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-obs-x`}>{t.obstacleXLabel}</label>
                  <span className={styles.sliderValue}>
                    {scene.hasObstacleConstraint ? `${params.obstacleX.toFixed(2)} m` : '—'}
                  </span>
                </div>
                <input
                  id={`${baseId}-obs-x`}
                  type="range"
                  min={0.08}
                  max={0.75}
                  step={0.01}
                  value={params.obstacleX}
                  disabled={!scene.hasObstacleConstraint}
                  onChange={e => updateParam('obstacleX', Number(e.target.value))}
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-obs-y`}>{t.obstacleYLabel}</label>
                  <span className={styles.sliderValue}>
                    {scene.hasObstacleConstraint ? `${params.obstacleY.toFixed(2)} m` : '—'}
                  </span>
                </div>
                <input
                  id={`${baseId}-obs-y`}
                  type="range"
                  min={0.03}
                  max={0.55}
                  step={0.01}
                  value={params.obstacleY}
                  disabled={!scene.hasObstacleConstraint}
                  onChange={e => updateParam('obstacleY', Number(e.target.value))}
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-obs-r`}>{t.obstacleRadiusLabel}</label>
                  <span className={styles.sliderValue}>
                    {scene.hasObstacleConstraint ? `${params.obstacleRadiusM.toFixed(3)} m` : '—'}
                  </span>
                </div>
                <input
                  id={`${baseId}-obs-r`}
                  type="range"
                  min={0.02}
                  max={0.16}
                  step={0.005}
                  value={params.obstacleRadiusM}
                  disabled={!scene.hasObstacleConstraint}
                  onChange={e =>
                    updateParam('obstacleRadiusM', Number(e.target.value))
                  }
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-obs-m`}>{t.safetyMarginLabel}</label>
                  <span className={styles.sliderValue}>
                    {scene.hasObstacleConstraint ? `${params.safetyMarginM.toFixed(3)} m` : '—'}
                  </span>
                </div>
                <input
                  id={`${baseId}-obs-m`}
                  type="range"
                  min={0.0}
                  max={0.06}
                  step={0.005}
                  value={params.safetyMarginM}
                  disabled={!scene.hasObstacleConstraint}
                  onChange={e =>
                    updateParam('safetyMarginM', Number(e.target.value))
                  }
                />
              </div>
            </div>

            {scene.hasObstacleConstraint && scene.requiredClearanceM !== null && (
              <div className={styles.sumChip}>
                <span>{t.keepoutSumPrefix}</span>
                <code>{scene.requiredClearanceM.toFixed(3)} m</code>
              </div>
            )}

            <div className={styles.toggleBlock}>
              <label
                className={`${styles.toggleRow} ${!scene.hasPathStage ? styles.toggleRowDisabled : ''}`}
                htmlFor={`${baseId}-midpoint`}>
                <input
                  id={`${baseId}-midpoint`}
                  type="checkbox"
                  checked={params.enableMidpointConstraints}
                  disabled={!scene.hasPathStage}
                  aria-describedby={`${baseId}-midpoint-hint`}
                  onChange={e =>
                    updateParam('enableMidpointConstraints', e.target.checked)
                  }
                />
                <span>{t.midpointToggle}</span>
              </label>
              <p className={styles.fieldHint} id={`${baseId}-midpoint-hint`}>
                {scene.hasPathStage
                  ? t.midpointHintPath
                  : t.midpointHintDisabled}
              </p>
            </div>
          </div>

          {/* Right Viewport Column */}
          <div className={styles.viewportCol}>
            {/* Prominent safe_to_execute & pose=None rejection banner */}
            <div
              className={`${styles.alertBanner} ${activeSafe ? styles.alertSuccess : styles.alertDanger}`}
              role="status"
              aria-live="polite">
              {activeSafe ? (
                <ShieldCheck size={16} aria-hidden="true" />
              ) : (
                <AlertOctagon size={16} aria-hidden="true" />
              )}
              <div>
                <strong>
                  {activeSafe ? t.verdictSafeTitle : t.verdictRejectTitle}
                </strong>
                {' — '}
                <span>
                  {activeSafe
                    ? t.verdictSafeBody
                    : effectiveStage === 'path'
                      ? t.verdictRejectPathEmpty
                      : scene.hasPathStage && !scene.subgoal.safeToExecute
                        ? t.verdictRejectSubgoalBlocksPath
                        : t.verdictRejectSubgoalNull}
                </span>
                {!activeSafe && activeConflicts.length > 0 && (
                  <div className={styles.conflictChipRow}>
                    <span className={styles.miniLabel}>
                      {t.verdictConflictsLabel}:
                    </span>
                    {activeConflicts.map((c, idx) => (
                      <span
                        key={`${c.name}-${c.nodeIndex ?? 'sub'}-${idx}`}
                        className={styles.conflictChip}>
                        {c.name}
                        {c.nodeIndex !== null ? `@q${c.nodeIndex}` : ''} ={' '}
                        {fmt(c.residual, 4)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* KPI Summary Grid (<dl> > <div>) */}
            <dl className={styles.kpiGrid}>
              <div className={styles.kpiCard}>
                <dt>{t.kpiStatusLabel}</dt>
                <dd className={activeSafe ? styles.valSafe : styles.valDanger}>
                  {activeStatus}
                  <span className={styles.kpiSub}>
                    safe_to_execute = {activeSafe ? t.yesLabel : t.noLabel}
                  </span>
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiInitLabel}</dt>
                <dd>
                  {effectiveStage === 'path' && activePath
                    ? activePath.selectedInit ?? '—'
                    : scene.subgoal.selectedStartIndex !== null
                      ? `${t.kpiSeedPrefix}${scene.subgoal.selectedStartIndex}`
                      : '—'}
                  <span className={styles.kpiSub}>
                    {effectiveStage === 'path' && activePath
                      ? `n = ${activePath.candidatesEvaluated}`
                      : `n = ${scene.subgoal.startsEvaluated}`}
                  </span>
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiMaxViolLabel}</dt>
                <dd
                  className={
                    activeMaxViol !== null && activeMaxViol <= epsFeas
                      ? styles.valSafe
                      : styles.valDanger
                  }>
                  {fmtSci(activeMaxViol)}
                  <span className={styles.kpiSub}>
                    {activeMaxViol !== null && activeMaxViol <= epsFeas
                      ? '≤ 1.00e-3'
                      : '> 1.00e-3'}
                  </span>
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>
                  {effectiveStage === 'path'
                    ? t.kpiGeomLabelPath
                    : t.kpiGeomLabelSubgoal}
                </dt>
                <dd>
                  {effectiveStage === 'path' && activePath ? (
                    <>
                      {activePath.safeToExecute && activePath.pathLengthM !== null
                        ? `${activePath.pathLengthM.toFixed(4)} m`
                        : t.kpiEmptyTrajLabel}
                      <span className={styles.kpiSub}>
                        d_body={fmt(activePath.minBodyDistM, 4)} m
                        {scene.requiredClearanceM !== null
                          ? ` (${t.kpiSubPrefix} ${scene.requiredClearanceM.toFixed(3)} m)`
                          : ''}
                      </span>
                    </>
                  ) : scene.subgoal.pose !== null ? (
                    <>
                      ({scene.subgoal.pose.x.toFixed(3)},{' '}
                      {scene.subgoal.pose.y.toFixed(3)})
                      <span className={styles.kpiSub}>
                        θ = {scene.subgoal.pose.theta.toFixed(4)} rad
                      </span>
                    </>
                  ) : (
                    t.kpiNullLabel
                  )}
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiIterLabel}</dt>
                <dd>
                  {activeIters}
                  <span className={styles.kpiSub}>
                    λ = {fmtSci(activeLamSnap)}
                  </span>
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiObjLabel}</dt>
                <dd>
                  {fmtSci(activeObjSnap)}
                  <span className={styles.kpiSub}>
                    iter = {activeIterNum}
                  </span>
                </dd>
              </div>
            </dl>

            {/* SVG #1: 2D SE(2) Scene Canvas */}
            <div className={styles.chartBlock}>
              <div className={styles.chartHeader}>
                <h4 className={styles.panelTitle}>
                  <Crosshair size={15} aria-hidden="true" />
                  {t.sceneHeading}
                </h4>
                <span className={styles.tagPill}>{t.sceneBadge}</span>
              </div>

              <div className={styles.svgFrame}>
                <svg
                  className={styles.sceneSvg}
                  viewBox={`0 0 ${SCENE_W} ${SCENE_H}`}
                  role="group"
                  aria-label={t.sceneAriaLabel}>
                  {/* Workspace bounds rect & metric grid */}
                  <rect
                    x={offX}
                    y={offY}
                    width={drawW}
                    height={drawH}
                    className={styles.boundsRect}
                  />
                  {xTicks.map(xv => (
                    <g key={`gx-${xv}`}>
                      <line
                        x1={wx(xv)}
                        y1={offY}
                        x2={wx(xv)}
                        y2={offY + drawH}
                        className={styles.gridLine}
                      />
                      <text
                        x={wx(xv)}
                        y={offY + drawH + 14}
                        textAnchor="middle"
                        className={styles.axisLabel}>
                        {xv.toFixed(1)}
                      </text>
                    </g>
                  ))}
                  {yTicks.map(yv => (
                    <g key={`gy-${yv}`}>
                      <line
                        x1={offX}
                        y1={wy(yv)}
                        x2={offX + drawW}
                        y2={wy(yv)}
                        className={styles.gridLine}
                      />
                      <text
                        x={offX - 6}
                        y={wy(yv) + 3}
                        textAnchor="end"
                        className={styles.axisLabel}>
                        {yv.toFixed(1)}
                      </text>
                    </g>
                  ))}
                  <line
                    x1={offX}
                    y1={offY + drawH}
                    x2={offX + drawW}
                    y2={offY + drawH}
                    className={styles.axisLine}
                  />
                  <line
                    x1={offX}
                    y1={offY}
                    x2={offX}
                    y2={offY + drawH}
                    className={styles.axisLine}
                  />
                  <text
                    x={offX + drawW - 2}
                    y={offY + drawH + 26}
                    textAnchor="end"
                    className={styles.axisLabel}>
                    x (m)
                  </text>
                  <text
                    x={offX - 32}
                    y={offY + 6}
                    textAnchor="start"
                    className={styles.axisLabel}>
                    y (m)
                  </text>

                  {/* Obstacle disk + keepout margin ring */}
                  {scene.obstacleCenter && scene.requiredClearanceM !== null && (
                    <g>
                      <circle
                        cx={wx(scene.obstacleCenter[0])}
                        cy={wy(scene.obstacleCenter[1])}
                        r={scene.requiredClearanceM * pxPerM}
                        className={styles.obstacleKeepout}
                      />
                      <circle
                        cx={wx(scene.obstacleCenter[0])}
                        cy={wy(scene.obstacleCenter[1])}
                        r={Math.max(2, scene.obstacleRadiusM * pxPerM)}
                        className={styles.obstacleBody}
                      />
                    </g>
                  )}

                  {/* Cup rim targets & tolerance ring */}
                  <g>
                    {scene.targetOffset && (
                      <circle
                        cx={wx(scene.cupPrimary[0] + scene.targetOffset[0])}
                        cy={wy(scene.cupPrimary[1] + scene.targetOffset[1])}
                        r={Math.max(4, scene.targetTolM * pxPerM)}
                        className={styles.cupRing}
                      />
                    )}
                    <circle
                      cx={wx(scene.cupPrimary[0])}
                      cy={wy(scene.cupPrimary[1])}
                      r={4.2}
                      className={styles.cupDot}
                    />
                    {scene.targetOffset &&
                      (scene.targetOffset[0] !== 0 ||
                        scene.targetOffset[1] !== 0) && (
                        <circle
                          cx={wx(scene.cupPrimary[0] + scene.targetOffset[0])}
                          cy={wy(scene.cupPrimary[1] + scene.targetOffset[1])}
                          r={3.2}
                          className={styles.targetOffsetDot}
                        />
                      )}
                    {scene.cupSecondary && (
                      <>
                        <circle
                          cx={wx(scene.cupSecondary[0])}
                          cy={wy(scene.cupSecondary[1])}
                          r={Math.max(4, scene.targetTolM * pxPerM)}
                          className={styles.cupRing}
                        />
                        <circle
                          cx={wx(scene.cupSecondary[0])}
                          cy={wy(scene.cupSecondary[1])}
                          r={4.2}
                          className={styles.cupDot}
                        />
                      </>
                    )}
                  </g>

                  {/* Straight chord reference for path view */}
                  {effectiveStage === 'path' && displayNodes.length >= 2 && (
                    <line
                      x1={wx(displayNodes[0].x)}
                      y1={wy(displayNodes[0].y)}
                      x2={wx(displayNodes[displayNodes.length - 1].x)}
                      y2={wy(displayNodes[displayNodes.length - 1].y)}
                      className={styles.chordRefLine}
                    />
                  )}

                  {/* Start teapot frame */}
                  {renderTeapot(
                    scene.start,
                    styles.teapotRodStart,
                    styles.teapotDotStart,
                    'start-teapot',
                  )}

                  {/* Path polyline & highlighted violating segments */}
                  {effectiveStage === 'path' && displayNodes.length >= 2 && (
                    <>
                      <polyline
                        points={pathPolylinePts}
                        className={
                          activeSafe ? styles.pathSafeLine : styles.pathDiagLine
                        }
                      />
                      {displayNodes.slice(0, -1).map((node, segIdx) => {
                        if (!violatingSegs.has(segIdx)) return null;
                        const next = displayNodes[segIdx + 1];
                        return (
                          <line
                            key={`vseg-${segIdx}`}
                            x1={wx(node.x)}
                            y1={wy(node.y)}
                            x2={wx(next.x)}
                            y2={wy(next.y)}
                            className={styles.tunnelSegLine}
                          />
                        );
                      })}
                      {/* Goal teapot */}
                      {renderTeapot(
                        displayNodes[displayNodes.length - 1],
                        activeSafe ? styles.teapotRodGoal : styles.teapotRodDiag,
                        activeSafe ? styles.teapotDotGoal : styles.teapotDotDiag,
                        'goal-teapot',
                      )}
                      {/* Focusable waypoints */}
                      {displayNodes.map((node, idx) => {
                        const isSel = selectedWpIdx === idx;
                        return (
                          <g
                            key={`wp-${idx}`}
                            className={styles.waypointHit}
                            role="button"
                            tabIndex={0}
                            aria-label={`q${idx}: x=${node.x.toFixed(3)}m, y=${node.y.toFixed(3)}m, theta=${node.theta.toFixed(3)}rad`}
                            onClick={() => setSelectedWpIdx(idx)}
                            onKeyDown={e => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setSelectedWpIdx(idx);
                              }
                            }}>
                            <circle
                              cx={wx(node.x)}
                              cy={wy(node.y)}
                              r={10}
                              fill="transparent"
                            />
                            <circle
                              cx={wx(node.x)}
                              cy={wy(node.y)}
                              r={7}
                              className={styles.waypointFocusRing}
                            />
                            <circle
                              cx={wx(node.x)}
                              cy={wy(node.y)}
                              r={isSel ? 5 : 3.6}
                              className={
                                isSel
                                  ? styles.waypointDotSelected
                                  : activeSafe
                                    ? styles.waypointDot
                                    : styles.waypointDotDiag
                              }
                            />
                          </g>
                        );
                      })}
                      {/* Inspected waypoint teapot */}
                      {inspectedWp &&
                        inspectedWp.idx > 0 &&
                        inspectedWp.idx < displayNodes.length - 1 &&
                        renderTeapot(
                          inspectedWp.pose,
                          styles.teapotRodGoal,
                          styles.teapotDotGoal,
                          'inspected-teapot',
                        )}
                      {/* Chord tunneling violation markers */}
                      {displayViolPts.map((vp, idx) => {
                        const pt = vp.constraintName.includes('spout')
                          ? vp.spoutPos
                          : vp.bodyPos;
                        return (
                          <circle
                            key={`tun-${idx}`}
                            cx={wx(pt[0])}
                            cy={wy(pt[1])}
                            r={4.6}
                            className={styles.tunnelDot}
                          />
                        );
                      })}
                    </>
                  )}

                  {/* Subgoal teapot */}
                  {effectiveStage === 'subgoal' &&
                    displaySubPose &&
                    renderTeapot(
                      displaySubPose,
                      activeSafe ? styles.teapotRodGoal : styles.teapotRodDiag,
                      activeSafe ? styles.teapotDotGoal : styles.teapotDotDiag,
                      'subgoal-teapot',
                    )}

                  {/* Dynamic pill badges (zero clipping, CJK+Latin width estimated) */}
                  <g>
                    <rect
                      x={startPillX - startPillW * 0.5}
                      y={startPillY - 9}
                      width={startPillW}
                      height={18}
                      rx={9}
                      className={styles.pillBgNeutral}
                    />
                    <text
                      x={startPillX}
                      y={startPillY + 3.2}
                      textAnchor="middle"
                      className={styles.pillTextNeutral}>
                      {t.svgTagStart}
                    </text>

                    <rect
                      x={cupPrimaryPillX - cupPrimaryPillW * 0.5}
                      y={cupPrimaryPillY - 9}
                      width={cupPrimaryPillW}
                      height={18}
                      rx={9}
                      className={styles.pillBgSuccess}
                    />
                    <text
                      x={cupPrimaryPillX}
                      y={cupPrimaryPillY + 3.2}
                      textAnchor="middle"
                      className={styles.pillTextSuccess}>
                      {cupPrimaryLabel}
                    </text>

                    {scene.cupSecondary && (
                      <>
                        <rect
                          x={cupSecondaryPillX - cupSecondaryPillW * 0.5}
                          y={cupSecondaryPillY - 9}
                          width={cupSecondaryPillW}
                          height={18}
                          rx={9}
                          className={styles.pillBgSuccess}
                        />
                        <text
                          x={cupSecondaryPillX}
                          y={cupSecondaryPillY + 3.2}
                          textAnchor="middle"
                          className={styles.pillTextSuccess}>
                          {t.svgTagCupRight}
                        </text>
                      </>
                    )}

                    {goalPoseForBadge && (
                      <>
                        <rect
                          x={goalPillX - goalPillW * 0.5}
                          y={goalPillY - 9}
                          width={goalPillW}
                          height={18}
                          rx={9}
                          className={
                            activeSafe
                              ? styles.pillBgInfo
                              : styles.pillBgDanger
                          }
                        />
                        <text
                          x={goalPillX}
                          y={goalPillY + 3.2}
                          textAnchor="middle"
                          className={
                            activeSafe
                              ? styles.pillTextInfo
                              : styles.pillTextDanger
                          }>
                          {goalPillLabel}
                        </text>
                      </>
                    )}

                    {obsPillPos && (
                      <>
                        <rect
                          x={obsPillPos.x - obsPillPos.w * 0.5}
                          y={obsPillPos.y - 9}
                          width={obsPillPos.w}
                          height={18}
                          rx={9}
                          className={styles.pillBgDanger}
                        />
                        <text
                          x={obsPillPos.x}
                          y={obsPillPos.y + 3.2}
                          textAnchor="middle"
                          className={styles.pillTextDanger}>
                          {obsPillLabel}
                        </text>
                      </>
                    )}

                    {displayViolPts.length > 0 && (() => {
                      const first = displayViolPts[0];
                      const pt = first.constraintName.includes('spout')
                        ? first.spoutPos
                        : first.bodyPos;
                      const tx = clampPillCenterX(wx(pt[0]), tunnelPillW);
                      const ty = clampPillCenterY(wy(pt[1]) - 36);
                      return (
                        <>
                          <line
                            x1={wx(pt[0])}
                            y1={wy(pt[1]) - 5}
                            x2={tx}
                            y2={ty + 9}
                            className={styles.tunnelSegLine}
                            strokeWidth={1.2}
                          />
                          <rect
                            x={tx - tunnelPillW * 0.5}
                            y={ty - 9}
                            width={tunnelPillW}
                            height={18}
                            rx={9}
                            className={styles.pillBgDanger}
                          />
                          <text
                            x={tx}
                            y={ty + 3.2}
                            textAnchor="middle"
                            className={styles.pillTextDanger}>
                            {tunnelPillLabel}
                          </text>
                        </>
                      );
                    })()}
                  </g>
                </svg>
              </div>

              <div className={styles.legendRow}>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchTeapot}`} />
                  {t.legendTeapot}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchSafePath}`} />
                  {t.legendSafePath}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchDiagPath}`} />
                  {t.legendDiagPath}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchStraightRef}`} />
                  {t.legendStraightRef}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchObstacle}`} />
                  {t.legendObstacle}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchTunnel}`} />
                  {t.legendTunnel}
                </span>
              </div>

              {/* Iteration scrubber & waypoint readout */}
              <div className={styles.scrubberRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-scrubber`}>{t.scrubberLabel}</label>
                  <span className={styles.sliderValue}>
                    {safeSnapIdx + 1} / {Math.max(1, totalSnapshots)}
                  </span>
                </div>
                <input
                  id={`${baseId}-scrubber`}
                  type="range"
                  min={0}
                  max={maxSnapIdx}
                  step={1}
                  value={safeSnapIdx}
                  disabled={totalSnapshots <= 1}
                  onChange={e => {
                    setPlaying(false);
                    setSnapIdx(Number(e.target.value));
                  }}
                />
                <p className={styles.scrubberMeta}>
                  {t.scrubberMeta
                    .replace('{idx}', String(safeSnapIdx + 1))
                    .replace('{total}', String(Math.max(1, totalSnapshots)))
                    .replace('{iter}', String(activeIterNum))
                    .replace('{obj}', fmtSci(activeObjSnap))
                    .replace('{lam}', fmtSci(activeLamSnap))}
                </p>
                {effectiveStage === 'path' && (
                  <p className={styles.scrubberMeta}>
                    {inspectedWp
                      ? t.waypointInspectLabel
                          .replace('{idx}', String(inspectedWp.idx))
                          .replace('{x}', inspectedWp.pose.x.toFixed(4))
                          .replace('{y}', inspectedWp.pose.y.toFixed(4))
                          .replace('{theta}', inspectedWp.pose.theta.toFixed(4))
                      : t.waypointInspectHint}
                  </p>
                )}
              </div>
            </div>

            {/* SVG #2 & #3: Cost Convergence & Residual Bars */}
            <div className={styles.subPlotsGrid}>
              <div className={styles.chartBlock}>
                <div className={styles.chartHeader}>
                  <h4 className={styles.panelTitle}>
                    <TrendingDown size={15} aria-hidden="true" />
                    {t.costChartHeading}
                  </h4>
                  <span className={styles.tagPill}>{t.costChartBadge}</span>
                </div>
                <div className={styles.svgFrame}>
                  <svg
                    className={styles.sceneSvg}
                    viewBox={`0 0 ${SUB_W} ${SUB_H}`}
                    role="img"
                    aria-label={t.costChartAriaLabel}>
                    {costTicks.map(p => {
                      const y = COST_PAD_T + costPlotH - ((p - logMin) / logSpan) * costPlotH;
                      return (
                        <g key={`ct-${p}`}>
                          <line
                            x1={COST_PAD_L}
                            y1={y}
                            x2={SUB_W - COST_PAD_R}
                            y2={y}
                            className={styles.gridLine}
                          />
                          <text
                            x={COST_PAD_L - 6}
                            y={y + 3}
                            textAnchor="end"
                            className={styles.axisLabel}>
                            1e{p}
                          </text>
                        </g>
                      );
                    })}
                    <line
                      x1={COST_PAD_L}
                      y1={COST_PAD_T + costPlotH}
                      x2={SUB_W - COST_PAD_R}
                      y2={COST_PAD_T + costPlotH}
                      className={styles.axisLine}
                    />
                    <line
                      x1={COST_PAD_L}
                      y1={COST_PAD_T}
                      x2={COST_PAD_L}
                      y2={COST_PAD_T + costPlotH}
                      className={styles.axisLine}
                    />
                    {costSeries.length >= 2 && (
                      <polyline points={costPolyline} className={styles.curveCost} />
                    )}
                    {costSeries.length > 0 && (
                      <>
                        <line
                          x1={cxCost(safeSnapIdx)}
                          y1={COST_PAD_T}
                          x2={cxCost(safeSnapIdx)}
                          y2={COST_PAD_T + costPlotH}
                          className={styles.cursorLine}
                        />
                        <circle
                          cx={cxCost(safeSnapIdx)}
                          cy={cyCost(costSeries[safeSnapIdx] ?? costSeries[0])}
                          r={4.2}
                          className={styles.cursorDot}
                        />
                      </>
                    )}
                    <text
                      x={COST_PAD_L + costPlotW * 0.5}
                      y={SUB_H - 8}
                      textAnchor="middle"
                      className={styles.axisLabel}>
                      snapshot
                    </text>
                  </svg>
                </div>
              </div>

              <div className={styles.chartBlock}>
                <div className={styles.chartHeader}>
                  <h4 className={styles.panelTitle}>
                    <BarChart3 size={15} aria-hidden="true" />
                    {t.residualChartHeading}
                  </h4>
                  <span className={styles.tagPill}>{t.residualChartBadge}</span>
                </div>
                <div className={styles.svgFrame}>
                  <svg
                    className={styles.sceneSvg}
                    viewBox={`0 0 ${SUB_W} ${SUB_H}`}
                    role="img"
                    aria-label={t.residualChartAriaLabel}>
                    <line
                      x1={xZero}
                      y1={RES_PAD_T}
                      x2={xZero}
                      y2={RES_PAD_T + resPlotH}
                      className={styles.zeroLine}
                    />
                    <line
                      x1={xEps}
                      y1={RES_PAD_T}
                      x2={xEps}
                      y2={RES_PAD_T + resPlotH}
                      className={styles.epsLine}
                    />
                    <text
                      x={xZero}
                      y={RES_PAD_T - 6}
                      textAnchor="middle"
                      className={styles.axisLabel}>
                      0
                    </text>
                    <text
                      x={xEps + 4}
                      y={RES_PAD_T + 10}
                      textAnchor="start"
                      className={styles.svgTextDangerHalo}>
                      1e-3
                    </text>
                    {currentResiduals.map((r, i) => {
                      const slotH = resPlotH / Math.max(1, currentResiduals.length);
                      const barH = Math.min(20, slotH * 0.54);
                      const cy = RES_PAD_T + slotH * (i + 0.5);
                      const xEnd = rxVal(r.residual);
                      const bx = Math.min(xZero, xEnd);
                      const bw = Math.max(2, Math.abs(xEnd - xZero));
                      const barCls =
                        r.residual > epsFeas
                          ? styles.barDanger
                          : r.residual > 0
                            ? styles.barTol
                            : styles.barSafe;
                      const txtCls =
                        r.residual > epsFeas
                          ? styles.svgTextDangerHalo
                          : r.residual > 0
                            ? styles.svgTextAmberHalo
                            : styles.svgTextSuccessHalo;
                      return (
                        <g key={`rb-${r.name}`}>
                          <text
                            x={RES_PAD_L - 6}
                            y={cy + 3}
                            textAnchor="end"
                            className={styles.axisLabel}>
                            {shortConstraintName(r.name)}
                          </text>
                          <rect
                            x={bx}
                            y={cy - barH * 0.5}
                            width={bw}
                            height={barH}
                            rx={2}
                            className={barCls}
                          />
                          <text
                            x={SUB_W - 6}
                            y={cy + 3}
                            textAnchor="end"
                            className={txtCls}>
                            {r.residual.toExponential(1)}
                          </text>
                        </g>
                      );
                    })}
                    <text
                      x={RES_PAD_L + resPlotW * 0.5}
                      y={SUB_H - 8}
                      textAnchor="middle"
                      className={styles.axisLabel}>
                      c_k (≤ 1e-3)
                    </text>
                  </svg>
                </div>
              </div>
            </div>

            {/* straight_only vs multi_init comparison */}
            {scene.hasPathStage &&
              scene.straightOnlyPath &&
              scene.multiInitPath && (
                <div className={styles.cardPanel}>
                  <div className={styles.compareHeader}>{t.compareHeading}</div>
                  <div className={styles.tableScroll}>
                    <table className={styles.diagTable}>
                      <thead>
                        <tr>
                          <th>{t.compareColScheme}</th>
                          <th>{t.compareColStatus}</th>
                          <th>{t.compareColInit}</th>
                          <th>{t.compareColLen}</th>
                          <th>{t.compareColViol}</th>
                          <th>{t.compareColObj}</th>
                          <th>{t.compareColIters}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[
                          {label: 'straight_only', res: scene.straightOnlyPath},
                          {label: 'multi_init', res: scene.multiInitPath},
                        ].map(({label, res}) => (
                          <tr key={label}>
                            <td>{label}</td>
                            <td
                              className={
                                res.safeToExecute
                                  ? styles.valSafe
                                  : styles.valDanger
                              }>
                              {res.status} /{' '}
                              {res.safeToExecute ? t.yesLabel : t.noLabel}
                            </td>
                            <td>{res.selectedInit ?? '—'}</td>
                            <td>
                              {res.safeToExecute && res.pathLengthM !== null
                                ? `${res.pathLengthM.toFixed(4)} m`
                                : '()'}
                            </td>
                            <td
                              className={
                                res.maxHardViolation !== null &&
                                res.maxHardViolation <= epsFeas
                                  ? styles.valSafe
                                  : styles.valDanger
                              }>
                              {fmtSci(res.maxHardViolation)}
                            </td>
                            <td>{fmtSci(res.objective)}</td>
                            <td>{res.iterations}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
          </div>
        </div>

        {/* Collapsible Numerical Diagnostics Drawer (permanent id + hidden) */}
        <div className={styles.cardPanel}>
          <button
            type="button"
            className={styles.diagToggle}
            aria-expanded={diagOpen}
            aria-controls={diagPanelId}
            onClick={() => setDiagOpen(prev => !prev)}>
            <span>{t.diagToggleTitle}</span>
            <span className={styles.diagToggleMeta}>
              {diagOpen ? t.diagToggleHide : t.diagToggleShow}
              {diagOpen ? (
                <ChevronUp size={16} aria-hidden="true" />
              ) : (
                <ChevronDown size={16} aria-hidden="true" />
              )}
            </span>
          </button>

          <div
            id={diagPanelId}
            hidden={!diagOpen}
            className={styles.diagBody}>
            <p className={styles.diagIntro}>{t.diagIntro}</p>
            <div className={styles.configChip}>
              {t.diagConfigSummary
                .replace('{eps}', scene.config.epsFeas.toExponential(0))
                .replace('{reg}', scene.config.regWeight.toExponential(0))
                .replace('{vel}', scene.config.smoothVelWeight.toExponential(0))
                .replace('{acc}', scene.config.smoothAccWeight.toExponential(0))
                .replace('{pscale}', String(scene.config.pathConstraintScale))
                .replace('{sub}', String(scene.config.segmentSubsamples))
                .replace(
                  '{mid}',
                  params.enableMidpointConstraints ? t.onLabel : t.offLabel,
                )}
            </div>
            <p className={styles.diagIntro}>
              <strong>{t.diagReasonPrefix}:</strong> {activeReason}
            </p>
            <div className={styles.tableScroll}>
              <table className={styles.diagTable}>
                <thead>
                  <tr>
                    <th>{t.diagColConstraint}</th>
                    <th>{t.diagColKind}</th>
                    <th>{t.diagColNode}</th>
                    <th>{t.diagColResidual}</th>
                    <th>{t.diagColVerdict}</th>
                  </tr>
                </thead>
                <tbody>
                  {currentResiduals.map(r => (
                    <tr key={`dr-${r.name}`}>
                      <td>{r.name}</td>
                      <td>{r.kind}</td>
                      <td>{r.nodeIndex !== null ? `q${r.nodeIndex}` : 'subgoal'}</td>
                      <td>{r.residual.toExponential(4)}</td>
                      <td
                        className={
                          r.residual <= epsFeas ? styles.valSafe : styles.valDanger
                        }>
                        {r.residual <= epsFeas ? t.diagPass : t.diagFail}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {effectiveStage === 'path' && displayNodes.length > 0 && (
              <>
                <h5 className={styles.diagSubhead}>{t.diagWaypointsTitle}</h5>
                <div className={styles.tableScroll}>
                  <table className={styles.diagTable}>
                    <thead>
                      <tr>
                        <th>{t.diagColIdx}</th>
                        <th>{t.diagColX}</th>
                        <th>{t.diagColY}</th>
                        <th>{t.diagColTheta}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayNodes.map((p, idx) => (
                        <tr key={`wpt-${idx}`}>
                          <td>q{idx}</td>
                          <td>{p.x.toFixed(6)}</td>
                          <td>{p.y.toFixed(6)}</td>
                          <td>{p.theta.toFixed(6)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {effectiveStage === 'subgoal' && scene.subgoal.startSeeds.length > 0 && (
              <>
                <h5 className={styles.diagSubhead}>{t.diagSeedTitle}</h5>
                <div className={styles.tableScroll}>
                  <table className={styles.diagTable}>
                    <thead>
                      <tr>
                        <th>{t.diagColIdx}</th>
                        <th>{t.diagColX}</th>
                        <th>{t.diagColY}</th>
                        <th>{t.diagColTheta}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {scene.subgoal.startSeeds.map((p, idx) => (
                        <tr key={`sd-${idx}`}>
                          <td>seed #{idx}</td>
                          <td>{p.x.toFixed(4)}</td>
                          <td>{p.y.toFixed(4)}</td>
                          <td>{p.theta.toFixed(4)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </figure>
  );
}
