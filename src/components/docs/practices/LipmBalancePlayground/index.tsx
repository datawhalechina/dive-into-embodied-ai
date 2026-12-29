import React, {useEffect, useId, useMemo, useRef, useState} from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  SkipForward,
  Sliders,
} from 'lucide-react';
import {lipmPlaygroundText} from './messages';
import {
  SCENARIO_ORDER,
  buildEffectiveParams,
  clamp,
  createPresetConfig,
  runLipmSimulation,
  switchRobotConfig,
  type ControlMode,
  type PlaygroundConfig,
  type RobotPresetId,
  type ScenarioPresetId,
  type StanceMode,
} from './simulation';
import styles from './styles.module.css';

const TOP_W = 420;
const TOP_H = 340;
const TOP_PAD_L = 44;
const TOP_PAD_R = 16;
const TOP_PAD_T = 20;
const TOP_PAD_B = 34;

const SIDE_W = 360;
const SIDE_H = 340;
const SIDE_PAD_L = 40;
const SIDE_PAD_R = 18;
const SIDE_PAD_T = 26;
const SIDE_PAD_B = 72;

const SER_W = 620;
const SER_H = 292;
const SER_PAD_L = 56;
const SER_PAD_R = 48;
const SER_PLOT_W = SER_W - SER_PAD_L - SER_PAD_R;

const ROBOT_OPTIONS: readonly RobotPresetId[] = ['g1_scale', 'microduck_scale'];
const MODE_OPTIONS: readonly ControlMode[] = ['ankle', 'hip_cmp', 'stepping'];
const STANCE_OPTIONS: readonly StanceMode[] = ['single', 'double'];

function fmt(value: number, digits = 3): string {
  if (!Number.isFinite(value)) return '∞';
  return value.toFixed(digits);
}

function defaultCursorTick(
  preset: ScenarioPresetId,
  ticks: number,
): number {
  if (ticks <= 1) return 0;
  if (preset === 'g1_low_mu_violation') return Math.min(ticks - 1, 12);
  if (preset === 'g1_cmp_fwd_ok') return Math.min(ticks - 1, 22);
  if (preset === 'g1_step2_fwd_ok') return Math.min(ticks - 1, 95);
  if (preset === 'g1_force_pulse_ok') return Math.min(ticks - 1, 100);
  if (preset === 'g1_step1_fwd_ok' || preset === 'g1_single_lat_step') {
    return Math.min(ticks - 1, 40);
  }
  if (preset === 'microduck_hopf_80ms') {
    return Math.min(ticks - 1, Math.round(ticks * 0.92));
  }
  if (preset === 'microduck_step_ok') {
    return Math.min(ticks - 1, 26);
  }
  return Math.min(ticks - 1, Math.round(ticks * 0.16));
}

function niceScaleBar(spanM: number): number {
  if (spanM <= 0.35) return 0.05;
  if (spanM <= 0.7) return 0.1;
  if (spanM <= 1.5) return 0.2;
  return 0.5;
}

export default function LipmBalancePlayground(): React.JSX.Element {
  const t = lipmPlaygroundText();
  const baseId = useId().replace(/:/g, '');
  const draggingRef = useRef(false);

  const [preset, setPreset] = useState<ScenarioPresetId>('g1_step2_fwd_ok');
  const [config, setConfig] = useState<PlaygroundConfig>(() =>
    createPresetConfig('g1_step2_fwd_ok'),
  );
  const [cursorTick, setCursorTick] = useState<number>(95);
  const [playing, setPlaying] = useState<boolean>(false);

  const result = useMemo(() => runLipmSimulation(config), [config]);
  const maxTick = Math.max(0, result.trajectory.length - 1);
  const safeTick = clamp(cursorTick, 0, maxTick);
  const snap = result.trajectory[safeTick];

  useEffect(() => {
    setCursorTick(prev => Math.min(prev, Math.max(0, result.trajectory.length - 1)));
  }, [result.trajectory.length]);

  useEffect(() => {
    if (!playing) return;
    let rafId = 0;
    let lastTs = 0;
    let accumS = 0;
    const stepFrame = (ts: number) => {
      if (lastTs === 0) lastTs = ts;
      const elapsedS = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      accumS += elapsedS;
      const tickDelta = Math.floor(accumS / config.dtS);
      if (tickDelta > 0) {
        accumS -= tickDelta * config.dtS;
        setCursorTick(prev => {
          const next = prev + tickDelta;
          if (next >= maxTick) {
            setPlaying(false);
            return maxTick;
          }
          return next;
        });
      }
      rafId = window.requestAnimationFrame(stepFrame);
    };
    rafId = window.requestAnimationFrame(stepFrame);
    return () => window.cancelAnimationFrame(rafId);
  }, [playing, config.dtS, maxTick]);

  const selectPreset = (nextPreset: ScenarioPresetId) => {
    setPlaying(false);
    setPreset(nextPreset);
    const nextCfg = createPresetConfig(nextPreset);
    setConfig(nextCfg);
    const simPreview = runLipmSimulation(nextCfg);
    setCursorTick(defaultCursorTick(nextPreset, simPreview.trajectory.length));
  };

  const updateField = <K extends keyof PlaygroundConfig>(
    key: K,
    value: PlaygroundConfig[K],
  ) => {
    setConfig(prev => ({...prev, [key]: value}));
  };

  const handleRobotSwitch = (nextRobot: RobotPresetId) => {
    setPlaying(false);
    setConfig(prev => switchRobotConfig(prev, nextRobot));
    setCursorTick(0);
  };

  const handleTogglePlay = () => {
    if (!playing && safeTick >= maxTick) {
      setCursorTick(0);
    }
    setPlaying(prev => !prev);
  };

  const handleStepForward = () => {
    setPlaying(false);
    const stride = Math.max(1, Math.round(0.02 / config.dtS));
    setCursorTick(prev => (prev >= maxTick ? 0 : Math.min(maxTick, prev + stride)));
  };

  const handleReset = () => {
    selectPreset(preset);
  };

  // Compute swing phase intervals for time-series shading
  const swingIntervals = useMemo(() => {
    const out: {t0: number; t1: number}[] = [];
    let openStart: number | null = null;
    for (const pt of result.trajectory) {
      if (pt.inSwing && openStart === null) {
        openStart = pt.t;
      } else if (!pt.inSwing && openStart !== null) {
        out.push({t0: openStart, t1: pt.t});
        openStart = null;
      }
    }
    if (openStart !== null && result.trajectory.length > 0) {
      out.push({
        t0: openStart,
        t1: result.trajectory[result.trajectory.length - 1].t,
      });
    }
    return out;
  }, [result.trajectory]);

  const effectiveParams = useMemo(() => buildEffectiveParams(config), [config]);
  const bounds = result.bounds;
  const maxTimeS = Math.max(
    config.dtS,
    result.trajectory.length > 0
      ? result.trajectory[result.trajectory.length - 1].t
      : config.simDurationS,
  );

  // =========================================================================
  // SVG #1: Top-down isotropic 2D balance plane (SCALE_X === SCALE_Y)
  // =========================================================================
  const topPlotW = TOP_W - TOP_PAD_L - TOP_PAD_R;
  const topPlotH = TOP_H - TOP_PAD_T - TOP_PAD_B;
  const topViewport = useMemo(() => {
    const p = result.params;
    const fallCap = bounds.fallRadiusM * 1.15;
    let xMin = p.footXMin - 0.08 * p.zC;
    let xMax = p.footXMax + 0.08 * p.zC;
    let yMin = -0.5 * p.nominalStepWidth - p.footYHalf - 0.1 * p.zC;
    let yMax = 0.5 * p.nominalStepWidth + p.footYHalf + 0.1 * p.zC;

    for (const fp of result.footprints) {
      xMin = Math.min(xMin, fp.x + p.footXMin - 0.06 * p.zC);
      xMax = Math.max(xMax, fp.x + p.footXMax + 0.06 * p.zC);
      yMin = Math.min(yMin, fp.y - p.footYHalf - 0.06 * p.zC);
      yMax = Math.max(yMax, fp.y + p.footYHalf + 0.06 * p.zC);
    }
    for (const pt of result.trajectory) {
      const cx = clamp(pt.x, -fallCap * 1.6, fallCap * 2.2);
      const cy = clamp(pt.y, -fallCap * 1.6, fallCap * 1.6);
      xMin = Math.min(xMin, cx - 0.04 * p.zC);
      xMax = Math.max(xMax, cx + 0.04 * p.zC);
      yMin = Math.min(yMin, cy - 0.04 * p.zC);
      yMax = Math.max(yMax, cy + 0.04 * p.zC);
      if (pt.hasPlannedTarget) {
        xMin = Math.min(xMin, pt.targetFootX + p.footXMin);
        xMax = Math.max(xMax, pt.targetFootX + p.footXMax);
        yMin = Math.min(yMin, pt.targetFootY - p.footYHalf);
        yMax = Math.max(yMax, pt.targetFootY + p.footYHalf);
      }
      if (Math.hypot(pt.cmpX - pt.copX, pt.cmpY - pt.copY) > 1e-4) {
        xMin = Math.min(xMin, clamp(pt.cmpX, -fallCap, fallCap * 1.8));
        xMax = Math.max(xMax, clamp(pt.cmpX, -fallCap, fallCap * 1.8));
        yMin = Math.min(yMin, clamp(pt.cmpY, -fallCap, fallCap));
        yMax = Math.max(yMax, clamp(pt.cmpY, -fallCap, fallCap));
      }
    }
    // Keep low-mu friction disk completely framed when disk is compact.
    if (bounds.frictionRadiusM <= 0.45 * p.zC) {
      xMin = Math.min(xMin, -bounds.frictionRadiusM * 1.1);
      xMax = Math.max(xMax, bounds.frictionRadiusM * 1.25);
      yMin = Math.min(yMin, -bounds.frictionRadiusM * 1.1);
      yMax = Math.max(yMax, bounds.frictionRadiusM * 1.1);
    }
    if (result.fallen) {
      xMin = Math.min(xMin, -0.45 * bounds.fallRadiusM);
      xMax = Math.max(xMax, 0.9 * bounds.fallRadiusM);
      yMin = Math.min(yMin, -0.55 * bounds.fallRadiusM);
      yMax = Math.max(yMax, 0.55 * bounds.fallRadiusM);
    }

    const spanX = Math.max(xMax - xMin, p.zC * 0.45);
    const spanY = Math.max(yMax - yMin, p.zC * 0.45);
    const midX = 0.5 * (xMin + xMax);
    const midY = 0.5 * (yMin + yMax);
    const meterScale = Math.min(topPlotW / spanX, topPlotH / spanY);
    return {
      meterScale,
      midX,
      midY,
      visSpanX: topPlotW / meterScale,
      visSpanY: topPlotH / meterScale,
    };
  }, [result, bounds.fallRadiusM, bounds.frictionRadiusM, topPlotW, topPlotH]);

  // Identical isotropic scale on both X and Y axes.
  const txTop = (wx: number) =>
    TOP_PAD_L + topPlotW * 0.5 + (wx - topViewport.midX) * topViewport.meterScale;
  const tyTop = (wy: number) =>
    TOP_PAD_T + topPlotH * 0.5 - (wy - topViewport.midY) * topViewport.meterScale;

  const comTrailPts = result.trajectory
    .slice(0, safeTick + 1)
    .map(pt => `${txTop(pt.x).toFixed(1)},${tyTop(pt.y).toFixed(1)}`)
    .join(' ');
  const dcmTrailPts = result.trajectory
    .slice(0, safeTick + 1)
    .map(pt => `${txTop(pt.xiX).toFixed(1)},${tyTop(pt.xiY).toFixed(1)}`)
    .join(' ');

  const topGridStep = niceScaleBar(Math.max(topViewport.visSpanX, topViewport.visSpanY));
  const topGridXs: number[] = [];
  const topVisXMin = topViewport.midX - topViewport.visSpanX * 0.5;
  const topVisXMax = topViewport.midX + topViewport.visSpanX * 0.5;
  for (
    let gx = Math.ceil(topVisXMin / topGridStep) * topGridStep;
    gx <= topVisXMax;
    gx += topGridStep
  ) {
    topGridXs.push(Number(gx.toFixed(4)));
  }
  const topGridYs: number[] = [];
  const topVisYMin = topViewport.midY - topViewport.visSpanY * 0.5;
  const topVisYMax = topViewport.midY + topViewport.visSpanY * 0.5;
  for (
    let gy = Math.ceil(topVisYMin / topGridStep) * topGridStep;
    gy <= topVisYMax;
    gy += topGridStep
  ) {
    topGridYs.push(Number(gy.toFixed(4)));
  }

  // =========================================================================
  // SVG #2: Sagittal side-view inverted pendulum (x-z plane, isotropic angles)
  // =========================================================================
  const sidePlotW = SIDE_W - SIDE_PAD_L - SIDE_PAD_R;
  const sidePlotH = SIDE_H - SIDE_PAD_T - SIDE_PAD_B;
  const sideView = useMemo(() => {
    const p = result.params;
    let xMin = p.footXMin - 0.14 * p.zC;
    let xMax = p.footXMax + 0.2 * p.zC;
    for (const fp of result.footprints) {
      xMin = Math.min(xMin, fp.x + p.footXMin - 0.1 * p.zC);
      xMax = Math.max(xMax, fp.x + p.footXMax + 0.12 * p.zC);
    }
    for (const pt of result.trajectory) {
      xMin = Math.min(xMin, pt.x - 0.08 * p.zC);
      xMax = Math.max(xMax, pt.x + 0.08 * p.zC);
      if (pt.hasPlannedTarget) {
        xMin = Math.min(xMin, pt.targetFootX + p.footXMin - 0.06 * p.zC);
        xMax = Math.max(xMax, pt.targetFootX + p.footXMax + 0.06 * p.zC);
      }
    }
    const spanX = Math.max(xMax - xMin, p.zC * 0.9);
    const spanZ = p.zC * 1.18;
    const meterScale = Math.min(sidePlotW / spanX, sidePlotH / spanZ);
    return {
      meterScale,
      midX: 0.5 * (xMin + xMax),
      groundY: SIDE_H - SIDE_PAD_B,
    };
  }, [result, sidePlotW, sidePlotH]);

  const sxSide = (wx: number) =>
    SIDE_PAD_L + sidePlotW * 0.5 + (wx - sideView.midX) * sideView.meterScale;
  const szSide = (wz: number) => sideView.groundY - wz * sideView.meterScale;

  // Swing foot parabolic arc path in sagittal view
  const swingArcPath = useMemo(() => {
    if (!snap || !snap.inSwing) return '';
    const peakH = 0.2 * result.params.zC;
    const samples = 24;
    const cmds: string[] = [];
    for (let i = 0; i <= samples; i++) {
      const u = i / samples;
      const wx = snap.swingStartX + (snap.targetFootX - snap.swingStartX) * u;
      const wz = 4 * peakH * u * (1 - u);
      cmds.push(
        `${i === 0 ? 'M' : 'L'}${sxSide(wx).toFixed(1)},${szSide(wz).toFixed(1)}`,
      );
    }
    return cmds.join(' ');
  }, [snap, result.params.zC, sideView]);

  const swingFootPos = snap?.inSwing
    ? {
        x:
          snap.swingStartX +
          (snap.targetFootX - snap.swingStartX) * snap.swingProgress,
        z:
          4 *
          (0.2 * result.params.zC) *
          snap.swingProgress *
          (1 - snap.swingProgress),
      }
    : null;

  // =========================================================================
  // SVG #3: Synchronized Diagnostic Time-Series Plot
  // =========================================================================
  const serTopY1 = 22;
  const serTopY2 = 138;
  const serBotY1 = 178;
  const serBotY2 = 262;
  const axisKey = bounds.primaryAxis;

  const seriesScales = useMemo(() => {
    const p = result.params;
    const rect0Min = axisKey === 'x' ? p.footXMin : config.stanceMode === 'double' ? -0.5 * p.nominalStepWidth - p.footYHalf : -p.footYHalf;
    const rect0Max = axisKey === 'x' ? p.footXMax : config.stanceMode === 'double' ? 0.5 * p.nominalStepWidth + p.footYHalf : p.footYHalf;
    let lo = rect0Min;
    let hi = rect0Max;
    let maxUtil = 1.15;
    for (const pt of result.trajectory) {
      const vals =
        axisKey === 'x'
          ? [pt.x, pt.xiX, pt.copX, pt.cmpX]
          : [pt.y, pt.xiY, pt.copY, pt.cmpY];
      for (const v of vals) {
        if (Number.isFinite(v)) {
          lo = Math.min(lo, v);
          hi = Math.max(hi, v);
        }
      }
      if (Number.isFinite(pt.frictionUtil)) {
        maxUtil = Math.max(maxUtil, pt.frictionUtil * 1.1);
      }
    }
    const pad = Math.max(0.02 * p.zC, (hi - lo) * 0.1);
    return {
      lo: lo - pad,
      hi: hi + pad,
      rect0Min,
      rect0Max,
      maxUtil: Math.min(2.5, Math.max(1.25, Math.ceil(maxUtil * 10) / 10)),
    };
  }, [result, axisKey, config.stanceMode]);

  const txSer = (tS: number) =>
    SER_PAD_L + (clamp(tS, 0, maxTimeS) / maxTimeS) * SER_PLOT_W;
  const yTopSer = (val: number) => {
    const span = Math.max(1e-6, seriesScales.hi - seriesScales.lo);
    return serTopY2 - ((clamp(val, seriesScales.lo, seriesScales.hi) - seriesScales.lo) / span) * (serTopY2 - serTopY1);
  };
  const yUtilSer = (u: number) =>
    serBotY2 -
    (clamp(u, 0, seriesScales.maxUtil) / seriesScales.maxUtil) *
      (serBotY2 - serBotY1);
  const yMomSer = (ratio: number) =>
    serBotY2 - clamp(ratio, 0, 1) * (serBotY2 - serBotY1);

  const lMaxRef =
    axisKey === 'x'
      ? Math.max(1e-9, result.params.maxAngularMomentumY)
      : Math.max(1e-9, result.params.maxAngularMomentumX);

  const stride = Math.max(1, Math.floor(result.trajectory.length / 260));
  const sampled = useMemo(() => {
    const out = result.trajectory.filter((_, idx) => idx % stride === 0);
    const last = result.trajectory[result.trajectory.length - 1];
    if (last && out[out.length - 1] !== last) out.push(last);
    return out;
  }, [result.trajectory, stride]);

  const comSerPts = sampled
    .map(pt => `${txSer(pt.t).toFixed(1)},${yTopSer(axisKey === 'x' ? pt.x : pt.y).toFixed(1)}`)
    .join(' ');
  const dcmSerPts = sampled
    .map(pt => `${txSer(pt.t).toFixed(1)},${yTopSer(axisKey === 'x' ? pt.xiX : pt.xiY).toFixed(1)}`)
    .join(' ');
  const copSerPts = sampled
    .map(pt => `${txSer(pt.t).toFixed(1)},${yTopSer(axisKey === 'x' ? pt.copX : pt.copY).toFixed(1)}`)
    .join(' ');
  const cmpSerPts = sampled
    .map(pt => `${txSer(pt.t).toFixed(1)},${yTopSer(axisKey === 'x' ? pt.cmpX : pt.cmpY).toFixed(1)}`)
    .join(' ');
  const utilSerPts = sampled
    .map(pt => `${txSer(pt.t).toFixed(1)},${yUtilSer(pt.frictionUtil).toFixed(1)}`)
    .join(' ');
  const momSerPts = sampled
    .map(pt => {
      const lVal = axisKey === 'x' ? Math.abs(pt.lY) : Math.abs(pt.lX);
      return `${txSer(pt.t).toFixed(1)},${yMomSer(lVal / lMaxRef).toFixed(1)}`;
    })
    .join(' ');

  const scrubFromClientX = (clientX: number, target: SVGSVGElement) => {
    const rect = target.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((clientX - rect.left) / rect.width) * SER_W;
    const ratio = clamp((svgX - SER_PAD_L) / SER_PLOT_W, 0, 1);
    setPlaying(false);
    setCursorTick(Math.round(ratio * maxTick));
  };

  // Momentum peak utilization ratio across both axes
  const peakMomRatio = Math.max(
    result.params.maxAngularMomentumY > 0
      ? result.maxAngularMomentumY / result.params.maxAngularMomentumY
      : 0,
    result.params.maxAngularMomentumX > 0
      ? result.maxAngularMomentumX / result.params.maxAngularMomentumX
      : 0,
  );

  // Header badge status
  const statusBadge = result.fallen
    ? {
        cls: styles.badgeDanger,
        icon: <AlertOctagon size={15} aria-hidden="true" />,
        label:
          result.fallReason === 'friction_slip'
            ? t.badgeFallSlip
            : t.badgeFallTilt,
      }
    : result.frictionViolated
      ? {
          cls: styles.badgeWarn,
          icon: <AlertTriangle size={15} aria-hidden="true" />,
          label: t.badgeFrictionWarn,
        }
      : result.recovered
        ? {
            cls: styles.badgeSuccess,
            icon: <ShieldCheck size={15} aria-hidden="true" />,
            label: t.badgeRecovered,
          }
        : {
            cls: styles.badgeWarn,
            icon: <AlertTriangle size={15} aria-hidden="true" />,
            label: t.badgeNotSettled,
          };

  const hasCmpOffset =
    snap != null && Math.hypot(snap.cmpX - snap.copX, snap.cmpY - snap.copY) > 1e-4;
  const pushRad = (config.pushAngleDeg * Math.PI) / 180;
  const pushActiveNow =
    snap != null &&
    (snap.impulseApplied ||
      Math.hypot(snap.extForceX, snap.extForceY) > 1e-6 ||
      snap.t < config.pushStartS);
  const pushArrowLenPx = 28;
  const pushDirX = Math.cos(pushRad);
  const pushDirY = Math.sin(pushRad);

  const timeTicks = useMemo(() => {
    const step = maxTimeS <= 2.2 ? 0.5 : 1.0;
    const arr: number[] = [];
    for (let ts = 0; ts <= maxTimeS + 1e-6; ts += step) {
      arr.push(Number(ts.toFixed(2)));
    }
    return arr;
  }, [maxTimeS]);

  const refKindLabel = !bounds.isCardinal
    ? t.kpiBoundOblique
    : bounds.usesDoubleSupportLateralMargin
      ? t.kpiBoundDoubleRef
      : t.kpiBoundSingleRef;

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
          <span className={`${styles.stateBadge} ${statusBadge.cls}`}>
            {statusBadge.icon}
            {statusBadge.label}
          </span>
        </div>
      </figcaption>

      <div className={styles.interactiveBody} data-markdown-exclude>
        {/* Presets & Playback Transport */}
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
            {SCENARIO_ORDER.map(id => (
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

        {/* Main 2-column Interactive Workspace */}
        <div className={styles.workspaceGrid}>
          {/* Left Controls */}
          <div className={styles.controlsCol}>
            <h4 className={styles.panelTitle}>
              <Sliders size={15} aria-hidden="true" />
              {t.paramsHeading}
            </h4>

            <div className={styles.controlGroup}>
              <span className={styles.miniLabel}>{t.robotLabel}</span>
              <div
                className={styles.segmentedRow2}
                role="group"
                aria-label={t.robotLabel}>
                {ROBOT_OPTIONS.map(r => (
                  <button
                    key={r}
                    type="button"
                    className={styles.segBtn}
                    aria-pressed={config.robot === r}
                    onClick={() => handleRobotSwitch(r)}>
                    {t.robotOptions[r]}
                  </button>
                ))}
              </div>
            </div>

            <div className={styles.controlGroup}>
              <span className={styles.miniLabel}>{t.modeLabel}</span>
              <div
                className={styles.segmentedRow3}
                role="group"
                aria-label={t.modeLabel}>
                {MODE_OPTIONS.map(m => (
                  <button
                    key={m}
                    type="button"
                    className={styles.segBtn}
                    aria-pressed={config.mode === m}
                    onClick={() => updateField('mode', m)}>
                    {t.modeOptions[m]}
                  </button>
                ))}
              </div>
            </div>

            <div className={styles.controlGroup}>
              <span className={styles.miniLabel}>{t.stanceLabel}</span>
              <div
                className={styles.segmentedRow2}
                role="group"
                aria-label={t.stanceLabel}>
                {STANCE_OPTIONS.map(st => (
                  <button
                    key={st}
                    type="button"
                    className={styles.segBtn}
                    aria-pressed={config.stanceMode === st}
                    onClick={() => updateField('stanceMode', st)}>
                    {t.stanceOptions[st]}
                  </button>
                ))}
              </div>
            </div>

            <div className={styles.sliderList}>
              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-zc`}>{t.zCLabel}</label>
                  <span className={styles.sliderValue}>{fmt(config.zC, 3)} m</span>
                </div>
                <input
                  id={`${baseId}-zc`}
                  type="range"
                  min="0.08"
                  max="1.1"
                  step="0.005"
                  value={config.zC}
                  onChange={e => updateField('zC', Number.parseFloat(e.target.value))}
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-dv`}>{t.pushDvLabel}</label>
                  <span
                    className={`${styles.sliderValue} ${config.pushDv > bounds.critDvDelayedMps ? styles.valDanger : ''}`}>
                    {fmt(config.pushDv, 2)} m/s
                  </span>
                </div>
                <input
                  id={`${baseId}-dv`}
                  type="range"
                  min="0"
                  max="1.6"
                  step="0.01"
                  value={config.pushDv}
                  onChange={e => updateField('pushDv', Number.parseFloat(e.target.value))}
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-angle`}>{t.pushAngleLabel}</label>
                  <span className={styles.sliderValue}>{config.pushAngleDeg}°</span>
                </div>
                <input
                  id={`${baseId}-angle`}
                  type="range"
                  min="-180"
                  max="180"
                  step="5"
                  value={config.pushAngleDeg}
                  aria-describedby={`${baseId}-angle-hint`}
                  onChange={e =>
                    updateField('pushAngleDeg', Number.parseInt(e.target.value, 10))
                  }
                />
                <p className={styles.fieldHint} id={`${baseId}-angle-hint`}>
                  {t.angleHint}
                </p>
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-pdur`}>{t.pushDurationLabel}</label>
                  <span className={styles.sliderValue}>
                    {config.pushDurationS <= 1e-6
                      ? t.impulseTag
                      : `${Math.round(config.pushDurationS * 1000)} ms`}
                  </span>
                </div>
                <input
                  id={`${baseId}-pdur`}
                  type="range"
                  min="0"
                  max="0.2"
                  step="0.005"
                  value={config.pushDurationS}
                  onChange={e =>
                    updateField('pushDurationS', Number.parseFloat(e.target.value))
                  }
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-steplen`}>{t.maxStepLengthLabel}</label>
                  <span className={styles.sliderValue}>
                    {fmt(config.maxStepLength, 2)} m
                  </span>
                </div>
                <input
                  id={`${baseId}-steplen`}
                  type="range"
                  min="0.04"
                  max="0.65"
                  step="0.01"
                  value={config.maxStepLength}
                  onChange={e =>
                    updateField('maxStepLength', Number.parseFloat(e.target.value))
                  }
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-maxsteps`}>{t.maxStepsLabel}</label>
                  <span className={styles.sliderValue}>{config.maxSteps}</span>
                </div>
                <input
                  id={`${baseId}-maxsteps`}
                  type="range"
                  min="0"
                  max="5"
                  step="1"
                  value={config.maxSteps}
                  onChange={e =>
                    updateField('maxSteps', Number.parseInt(e.target.value, 10))
                  }
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-delay`}>{t.delayLabel}</label>
                  <span
                    className={`${styles.sliderValue} ${bounds.hopfUnstable ? styles.valDanger : ''}`}>
                    {Math.round(config.observationDelayS * 1000)} ms
                  </span>
                </div>
                <input
                  id={`${baseId}-delay`}
                  type="range"
                  min="0"
                  max="0.2"
                  step="0.005"
                  value={config.observationDelayS}
                  onChange={e =>
                    updateField(
                      'observationDelayS',
                      Number.parseFloat(e.target.value),
                    )
                  }
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-kp`}>{t.dcmGainLabel}</label>
                  <span className={styles.sliderValue}>{fmt(config.dcmGain, 2)}</span>
                </div>
                <input
                  id={`${baseId}-kp`}
                  type="range"
                  min="0.1"
                  max="3.0"
                  step="0.05"
                  value={config.dcmGain}
                  onChange={e => updateField('dcmGain', Number.parseFloat(e.target.value))}
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-mu`}>{t.muLabel}</label>
                  <span
                    className={`${styles.sliderValue} ${result.frictionViolated ? styles.valDanger : ''}`}>
                    {fmt(config.frictionCoeff, 2)}
                  </span>
                </div>
                <input
                  id={`${baseId}-mu`}
                  type="range"
                  min="0.05"
                  max="1.2"
                  step="0.01"
                  value={config.frictionCoeff}
                  onChange={e =>
                    updateField('frictionCoeff', Number.parseFloat(e.target.value))
                  }
                />
              </div>
            </div>

            <div className={styles.toggleList}>
              <label className={styles.toggleRow} htmlFor={`${baseId}-slip`}>
                <input
                  id={`${baseId}-slip`}
                  type="checkbox"
                  checked={config.slipCausesFall}
                  onChange={e => updateField('slipCausesFall', e.target.checked)}
                />
                <span>{t.slipCausesFallToggle}</span>
              </label>
            </div>

            <p className={styles.inlineNote}>{t.referenceNote}</p>
          </div>

          {/* Right Visualization Surface */}
          <div className={styles.viewportCol}>
            {/* Alerts */}
            {(result.fallen || result.frictionViolated || bounds.hopfUnstable) && (
              <div className={styles.alertStack} role="status" aria-live="polite">
                {result.fallen && (
                  <div className={`${styles.alertBanner} ${styles.alertDanger}`}>
                    <AlertOctagon size={16} aria-hidden="true" />
                    <span>
                      <strong>
                        {result.fallReason === 'friction_slip'
                          ? t.alertSlipTitle
                          : t.alertTiltTitle}
                      </strong>
                      {result.fallReason === 'friction_slip'
                        ? t.alertSlipBody
                        : t.alertTiltBody}{' '}
                      ({result.fallTimeS !== null ? `${fmt(result.fallTimeS, 3)} s` : '-'})
                    </span>
                  </div>
                )}
                {!result.fallen && result.frictionViolated && (
                  <div className={`${styles.alertBanner} ${styles.alertWarn}`}>
                    <AlertTriangle size={16} aria-hidden="true" />
                    <span>
                      <strong>{t.alertFrictionTitle}</strong>
                      {t.alertFrictionBody} (η_max = {fmt(result.maxFrictionUtilization, 3)},{' '}
                      {result.frictionViolationCount} {t.kpiViolTicksUnit})
                    </span>
                  </div>
                )}
                {bounds.hopfUnstable && (
                  <div className={`${styles.alertBanner} ${styles.alertDanger}`}>
                    <AlertTriangle size={16} aria-hidden="true" />
                    <span>
                      <strong>{t.alertHopfTitle}</strong>
                      {t.alertHopfBody} (τ_d = {Math.round(config.observationDelayS * 1000)} ms ≥
                      τ_crit ={' '}
                      {bounds.hopfCritDelayS !== null
                        ? `${(bounds.hopfCritDelayS * 1000).toFixed(1)} ms`
                        : '∞'}
                      )
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* KPI Summary Cards */}
            <dl className={styles.kpiGrid}>
              <div className={styles.kpiCard}>
                <dt>{t.kpiStatusLabel}</dt>
                <dd
                  className={
                    result.fallen
                      ? styles.valDanger
                      : result.recovered
                        ? styles.valSafe
                        : styles.valWarn
                  }>
                  {result.stepsTaken} {t.kpiStepsUnit}
                  {result.fallTimeS !== null ? ` · @${fmt(result.fallTimeS, 2)}s` : ''}
                  {result.minStepWidthObservedM !== null && (
                    <span className={styles.kpiSub}>
                      {t.kpiMinWidthPrefix} {fmt(result.minStepWidthObservedM, 3)} m
                    </span>
                  )}
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiBoundLabel}</dt>
                <dd
                  className={
                    config.pushDv > bounds.critDvDelayedMps
                      ? styles.valDanger
                      : ''
                  }>
                  {fmt(bounds.critDvDelayedMps, 3)} / {fmt(config.pushDv, 2)} m/s
                  <span className={styles.kpiSub}>
                    {refKindLabel} · ω₀={fmt(bounds.omega0, 2)} rad/s
                    {bounds.usesDoubleSupportLateralMargin
                      ? ` (${t.kpiBoundSingleRef}: ${fmt(bounds.critDvSingleRefMps, 3)})`
                      : ''}
                  </span>
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiHopfLabel}</dt>
                <dd className={bounds.hopfUnstable ? styles.valDanger : ''}>
                  {bounds.hopfCritDelayS !== null
                    ? `${(bounds.hopfCritDelayS * 1000).toFixed(1)} ms`
                    : '∞'}
                  <span className={styles.kpiSub}>
                    τ_d={Math.round(config.observationDelayS * 1000)} ms · 1/ω₀=
                    {fmt(bounds.timeConstantS, 3)} s
                  </span>
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiFrictionLabel}</dt>
                <dd
                  className={
                    result.frictionViolated
                      ? styles.valDanger
                      : result.maxFrictionUtilization > 0.8
                        ? styles.valWarn
                        : ''
                  }>
                  {fmt(result.maxFrictionUtilization, 3)}
                  <span className={styles.kpiSub}>
                    μ·z_c={fmt(bounds.frictionRadiusM, 3)} m ·{' '}
                    {result.frictionViolationCount} {t.kpiViolTicksUnit}
                  </span>
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiDcmLabel}</dt>
                <dd>
                  {fmt(result.maxDcmOffsetM, 3)} / {fmt(bounds.supportEdgeActiveM, 3)} m
                  <span className={styles.kpiSub}>
                    max |CoM|={fmt(result.maxComOffsetM, 3)} m
                  </span>
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiMomentumLabel}</dt>
                <dd>
                  {(peakMomRatio * 100).toFixed(0)}%
                  <span className={styles.kpiSub}>
                    Ly={fmt(result.maxAngularMomentumY, 3)} · Lx=
                    {fmt(result.maxAngularMomentumX, 3)}
                  </span>
                </dd>
              </div>
            </dl>

            {/* Side-by-side Top-Down 2D Plane & Sagittal Inverted Pendulum */}
            <div className={styles.planesGrid}>
              {/* SVG #1: Top-down Isotropic Balance Plane */}
              <div className={styles.chartBlock}>
                <div className={styles.chartHeader}>
                  <h4 className={styles.panelTitle}>{t.topViewHeading}</h4>
                  <span className={styles.tagPill}>{t.topViewBadge}</span>
                </div>
                <div className={styles.svgFrame}>
                  <svg
                    className={styles.plotSvg}
                    viewBox={`0 0 ${TOP_W} ${TOP_H}`}
                    role="img"
                    aria-label={t.topViewAriaLabel}>
                    <defs>
                      <clipPath id={`${baseId}-top-clip`}>
                        <rect
                          x={TOP_PAD_L}
                          y={TOP_PAD_T}
                          width={topPlotW}
                          height={topPlotH}
                        />
                      </clipPath>
                    </defs>

                    {/* Grid */}
                    {topGridXs.map(gx => (
                      <g key={`tgx-${gx}`}>
                        <line
                          x1={txTop(gx)}
                          y1={TOP_PAD_T}
                          x2={txTop(gx)}
                          y2={TOP_H - TOP_PAD_B}
                          className={styles.gridLine}
                        />
                        <text
                          x={txTop(gx)}
                          y={TOP_H - 16}
                          textAnchor="middle"
                          className={styles.axisLabel}>
                          {gx.toFixed(topGridStep < 0.1 ? 2 : 1)}
                        </text>
                      </g>
                    ))}
                    {topGridYs.map(gy => (
                      <g key={`tgy-${gy}`}>
                        <line
                          x1={TOP_PAD_L}
                          y1={tyTop(gy)}
                          x2={TOP_W - TOP_PAD_R}
                          y2={tyTop(gy)}
                          className={styles.gridLine}
                        />
                        <text
                          x={TOP_PAD_L - 6}
                          y={tyTop(gy) + 3}
                          textAnchor="end"
                          className={styles.axisLabel}>
                          {gy.toFixed(topGridStep < 0.1 ? 2 : 1)}
                        </text>
                      </g>
                    ))}

                    <g clipPath={`url(#${baseId}-top-clip)`}>
                      {/* Anti-self-collision min_step_width band */}
                      {snap && config.mode === 'stepping' && (
                        <>
                          <rect
                            x={TOP_PAD_L}
                            y={tyTop(snap.stanceY + effectiveParams.minStepWidth)}
                            width={topPlotW}
                            height={
                              2 *
                              effectiveParams.minStepWidth *
                              topViewport.meterScale
                            }
                            className={styles.guardBand}
                          />
                          <line
                            x1={TOP_PAD_L}
                            y1={tyTop(snap.stanceY + effectiveParams.minStepWidth)}
                            x2={TOP_W - TOP_PAD_R}
                            y2={tyTop(snap.stanceY + effectiveParams.minStepWidth)}
                            className={styles.guardLine}
                          />
                          <line
                            x1={TOP_PAD_L}
                            y1={tyTop(snap.stanceY - effectiveParams.minStepWidth)}
                            x2={TOP_W - TOP_PAD_R}
                            y2={tyTop(snap.stanceY - effectiveParams.minStepWidth)}
                            className={styles.guardLine}
                          />
                        </>
                      )}

                      {/* 45° Tilt Fall Circle around current stance foot */}
                      {snap && (
                        <circle
                          cx={txTop(snap.stanceX)}
                          cy={tyTop(snap.stanceY)}
                          r={bounds.fallRadiusM * topViewport.meterScale}
                          className={styles.fallCircle}
                        />
                      )}

                      {/* True circular static friction cone disk centered at CoM */}
                      {snap && (
                        <circle
                          cx={txTop(snap.x)}
                          cy={tyTop(snap.y)}
                          r={bounds.frictionRadiusM * topViewport.meterScale}
                          className={
                            snap.frictionViolated
                              ? styles.frictionDiskSlip
                              : styles.frictionDiskOk
                          }
                        />
                      )}

                      {/* Past footprints */}
                      {result.footprints
                        .filter(fp => snap && fp.tick <= snap.tick)
                        .map((fp, idx) => (
                          <rect
                            key={`fp-${idx}`}
                            x={txTop(fp.x + effectiveParams.footXMin)}
                            y={tyTop(fp.y + effectiveParams.footYHalf)}
                            width={
                              (effectiveParams.footXMax -
                                effectiveParams.footXMin) *
                              topViewport.meterScale
                            }
                            height={
                              2 *
                              effectiveParams.footYHalf *
                              topViewport.meterScale
                            }
                            rx="2"
                            className={styles.footprintPast}
                          />
                        ))}

                      {/* Active support foot(s) */}
                      {snap && (
                        <>
                          <rect
                            x={txTop(snap.stanceX + effectiveParams.footXMin)}
                            y={tyTop(snap.stanceY + effectiveParams.footYHalf)}
                            width={
                              (effectiveParams.footXMax -
                                effectiveParams.footXMin) *
                              topViewport.meterScale
                            }
                            height={
                              2 *
                              effectiveParams.footYHalf *
                              topViewport.meterScale
                            }
                            rx="2.5"
                            className={styles.footSupport}
                          />
                          {snap.doubleSupport && !snap.inSwing && (
                            <rect
                              x={txTop(snap.otherFootX + effectiveParams.footXMin)}
                              y={tyTop(snap.otherFootY + effectiveParams.footYHalf)}
                              width={
                                (effectiveParams.footXMax -
                                  effectiveParams.footXMin) *
                                topViewport.meterScale
                              }
                              height={
                                2 *
                                effectiveParams.footYHalf *
                                topViewport.meterScale
                              }
                              rx="2.5"
                              className={styles.footSupport}
                            />
                          )}
                        </>
                      )}

                      {/* Planned landing foot box */}
                      {snap?.hasPlannedTarget && (
                        <rect
                          x={txTop(snap.targetFootX + effectiveParams.footXMin)}
                          y={tyTop(snap.targetFootY + effectiveParams.footYHalf)}
                          width={
                            (effectiveParams.footXMax -
                              effectiveParams.footXMin) *
                            topViewport.meterScale
                          }
                          height={
                            2 *
                            effectiveParams.footYHalf *
                            topViewport.meterScale
                          }
                          rx="2.5"
                          className={styles.footTarget}
                        />
                      )}

                      {/* Trajectories */}
                      {result.trajectory.length > 1 && (
                        <>
                          <polyline
                            points={comTrailPts}
                            className={styles.comTrail}
                          />
                          <polyline
                            points={dcmTrailPts}
                            className={styles.dcmTrail}
                          />
                        </>
                      )}

                      {/* CoP -> CMP & CoM -> ICP vector lines */}
                      {snap && (
                        <>
                          <line
                            x1={txTop(snap.x)}
                            y1={tyTop(snap.y)}
                            x2={txTop(snap.xiX)}
                            y2={tyTop(snap.xiY)}
                            className={styles.comDcmLink}
                          />
                          {hasCmpOffset && (
                            <line
                              x1={txTop(snap.copX)}
                              y1={tyTop(snap.copY)}
                              x2={txTop(snap.cmpX)}
                              y2={tyTop(snap.cmpY)}
                              className={styles.copCmpLink}
                            />
                          )}
                          {/* Push arrow pointing into CoM */}
                          {pushActiveNow && config.pushDv > 0.001 && (() => {
                            const cx = txTop(snap.x);
                            const cy = tyTop(snap.y);
                            const tipX = cx - pushDirX * 7;
                            const tipY = cy + pushDirY * 7;
                            const tailX = cx - pushDirX * (pushArrowLenPx + 7);
                            const tailY = cy + pushDirY * (pushArrowLenPx + 7);
                            const perpX = -pushDirY;
                            const perpY = -pushDirX;
                            const headPts = `${tipX.toFixed(1)},${tipY.toFixed(1)} ${(tipX - pushDirX * 8 + perpX * 4).toFixed(1)},${(tipY + pushDirY * 8 + perpY * 4).toFixed(1)} ${(tipX - pushDirX * 8 - perpX * 4).toFixed(1)},${(tipY + pushDirY * 8 - perpY * 4).toFixed(1)}`;
                            return (
                              <g>
                                <line
                                  x1={tailX}
                                  y1={tailY}
                                  x2={tipX - pushDirX * 5}
                                  y2={tipY + pushDirY * 5}
                                  className={styles.pushArrow}
                                />
                                <polygon
                                  points={headPts}
                                  className={styles.pushArrowHead}
                                />
                              </g>
                            );
                          })()}
                          {/* CoP square */}
                          <rect
                            x={txTop(snap.copX) - 4}
                            y={tyTop(snap.copY) - 4}
                            width="8"
                            height="8"
                            className={styles.copDot}
                          />
                          {/* CMP diamond */}
                          <polygon
                            points={`${txTop(snap.cmpX)},${tyTop(snap.cmpY) - 4.8} ${txTop(snap.cmpX) + 4.8},${tyTop(snap.cmpY)} ${txTop(snap.cmpX)},${tyTop(snap.cmpY) + 4.8} ${txTop(snap.cmpX) - 4.8},${tyTop(snap.cmpY)}`}
                            className={styles.cmpDot}
                          />
                          {/* ICP dot */}
                          <circle
                            cx={txTop(snap.xiX)}
                            cy={tyTop(snap.xiY)}
                            r="4.2"
                            className={styles.dcmDot}
                          />
                          {/* CoM dot */}
                          <circle
                            cx={txTop(snap.x)}
                            cy={tyTop(snap.y)}
                            r="5.2"
                            className={styles.comDot}
                          />
                          {/* Stance ankle crosshair */}
                          <line
                            x1={txTop(snap.stanceX) - 4}
                            y1={tyTop(snap.stanceY)}
                            x2={txTop(snap.stanceX) + 4}
                            y2={tyTop(snap.stanceY)}
                            className={styles.ankleCross}
                          />
                          <line
                            x1={txTop(snap.stanceX)}
                            y1={tyTop(snap.stanceY) - 4}
                            x2={txTop(snap.stanceX)}
                            y2={tyTop(snap.stanceY) + 4}
                            className={styles.ankleCross}
                          />
                        </>
                      )}
                    </g>

                    {/* Isotropic scale bar & right-hand frame labels */}
                    <g>
                      <line
                        x1={TOP_PAD_L + 8}
                        y1={TOP_H - 12}
                        x2={
                          TOP_PAD_L +
                          8 +
                          niceScaleBar(topViewport.visSpanX) *
                            topViewport.meterScale
                        }
                        y2={TOP_H - 12}
                        className={styles.scaleBar}
                      />
                      <text
                        x={TOP_PAD_L + 12 + niceScaleBar(topViewport.visSpanX) * topViewport.meterScale}
                        y={TOP_H - 8}
                        className={styles.svgTextMuted}>
                        {niceScaleBar(topViewport.visSpanX)} m
                      </text>
                      <text
                        x={TOP_W - TOP_PAD_R}
                        y={TOP_H - 8}
                        textAnchor="end"
                        className={styles.svgText}>
                        {t.svgTagFwd}
                      </text>
                      <text
                        x={TOP_PAD_L + 4}
                        y={TOP_PAD_T - 6}
                        className={styles.svgText}>
                        {t.svgTagLeft}
                      </text>
                    </g>
                  </svg>
                </div>

                <div className={styles.legendRow}>
                  <span>
                    <i className={`${styles.swatch} ${styles.swatchSupport}`} />
                    {t.legendSupport}
                  </span>
                  <span>
                    <i className={`${styles.swatch} ${styles.swatchTarget}`} />
                    {t.legendTarget}
                  </span>
                  <span>
                    <i className={`${styles.swatch} ${styles.swatchGuard}`} />
                    {t.legendGuard}
                  </span>
                  <span>
                    <i className={`${styles.swatch} ${styles.swatchFrictionDisk}`} />
                    {t.legendFrictionDisk}
                  </span>
                  <span>
                    <i className={`${styles.swatch} ${styles.swatchFallCircle}`} />
                    {t.legendFallCircle}
                  </span>
                  <span>
                    <i className={`${styles.swatch} ${styles.swatchCom}`} />
                    {t.legendCom}
                  </span>
                  <span>
                    <i className={`${styles.swatch} ${styles.swatchDcm}`} />
                    {t.legendDcm}
                  </span>
                  <span>
                    <i className={`${styles.swatch} ${styles.swatchCop}`} />
                    {t.legendCop}
                  </span>
                  <span>
                    <i className={`${styles.swatch} ${styles.swatchCmp}`} />
                    {t.legendCmp}
                  </span>
                </div>
              </div>

              {/* SVG #2: Sagittal Side-View Inverted Pendulum */}
              <div className={styles.chartBlock}>
                <div className={styles.chartHeader}>
                  <h4 className={styles.panelTitle}>{t.sideViewHeading}</h4>
                  <span className={styles.tagPill}>
                    z_c={fmt(effectiveParams.zC, 3)} m
                  </span>
                </div>
                <div className={styles.svgFrame}>
                  <svg
                    className={styles.plotSvg}
                    viewBox={`0 0 ${SIDE_W} ${SIDE_H}`}
                    role="img"
                    aria-label={t.sideViewAriaLabel}>
                    {/* Constant height guide */}
                    <line
                      x1={SIDE_PAD_L}
                      y1={szSide(effectiveParams.zC)}
                      x2={SIDE_W - SIDE_PAD_R}
                      y2={szSide(effectiveParams.zC)}
                      className={styles.heightGuide}
                    />
                    <text
                      x={SIDE_PAD_L - 6}
                      y={szSide(effectiveParams.zC) + 3}
                      textAnchor="end"
                      className={styles.axisLabel}>
                      {fmt(effectiveParams.zC, 2)}
                    </text>
                    <text
                      x={SIDE_PAD_L - 6}
                      y={sideView.groundY + 3}
                      textAnchor="end"
                      className={styles.axisLabel}>
                      0
                    </text>

                    {/* ±45° tilt boundary rays from stance ankle */}
                    {snap && (
                      <>
                        <line
                          x1={sxSide(snap.stanceX)}
                          y1={sideView.groundY}
                          x2={sxSide(snap.stanceX + effectiveParams.zC)}
                          y2={szSide(effectiveParams.zC)}
                          className={styles.tiltRay}
                        />
                        <line
                          x1={sxSide(snap.stanceX)}
                          y1={sideView.groundY}
                          x2={sxSide(snap.stanceX - effectiveParams.zC)}
                          y2={szSide(effectiveParams.zC)}
                          className={styles.tiltRay}
                        />
                      </>
                    )}

                    {/* Ground line */}
                    <line
                      x1={SIDE_PAD_L - 8}
                      y1={sideView.groundY}
                      x2={SIDE_W - SIDE_PAD_R + 6}
                      y2={sideView.groundY}
                      className={styles.groundLine}
                    />

                    {/* Asymmetric stance foot profile */}
                    {snap && (
                      <g>
                        <rect
                          x={sxSide(snap.stanceX + effectiveParams.footXMin)}
                          y={sideView.groundY - 7}
                          width={
                            (effectiveParams.footXMax -
                              effectiveParams.footXMin) *
                            sideView.meterScale
                          }
                          height="7"
                          rx="2"
                          className={styles.footProfile}
                        />
                        <line
                          x1={sxSide(snap.stanceX)}
                          y1={sideView.groundY - 12}
                          x2={sxSide(snap.stanceX)}
                          y2={sideView.groundY}
                          className={styles.ankleCross}
                        />
                        <text
                          x={sxSide(snap.stanceX + effectiveParams.footXMin)}
                          y={sideView.groundY - 12}
                          textAnchor="end"
                          className={styles.svgTextMuted}>
                          {t.svgTagHeel}
                        </text>
                        <text
                          x={sxSide(snap.stanceX + effectiveParams.footXMax)}
                          y={sideView.groundY - 12}
                          textAnchor="start"
                          className={styles.svgTextMuted}>
                          {t.svgTagToe}
                        </text>
                      </g>
                    )}

                    {/* Swing foot parabolic arc & moving silhouette */}
                    {swingArcPath && swingFootPos && (
                      <g>
                        <path d={swingArcPath} className={styles.swingArc} />
                        <rect
                          x={sxSide(swingFootPos.x + effectiveParams.footXMin)}
                          y={szSide(swingFootPos.z) - 6}
                          width={
                            (effectiveParams.footXMax -
                              effectiveParams.footXMin) *
                            sideView.meterScale
                          }
                          height="6"
                          rx="2"
                          className={styles.swingFoot}
                        />
                      </g>
                    )}

                    {/* Pendulum leg, moment ray, CMP ray, CoM & push arrow */}
                    {snap && (
                      <g>
                        <line
                          x1={sxSide(snap.copX)}
                          y1={sideView.groundY}
                          x2={sxSide(snap.x)}
                          y2={szSide(effectiveParams.zC)}
                          className={styles.momentRay}
                        />
                        {hasCmpOffset && (
                          <line
                            x1={sxSide(snap.cmpX)}
                            y1={sideView.groundY}
                            x2={sxSide(snap.x)}
                            y2={szSide(effectiveParams.zC)}
                            className={styles.cmpRay}
                          />
                        )}
                        <line
                          x1={sxSide(snap.stanceX)}
                          y1={sideView.groundY - 5}
                          x2={sxSide(snap.x)}
                          y2={szSide(effectiveParams.zC)}
                          className={styles.pendulumLeg}
                        />
                        {pushActiveNow &&
                          Math.abs(config.pushDv * Math.cos(pushRad)) > 0.01 && (() => {
                            const dir = Math.sign(Math.cos(pushRad));
                            const cx = sxSide(snap.x);
                            const cy = szSide(effectiveParams.zC);
                            const tipX = cx - dir * 11;
                            const tailX = cx - dir * 42;
                            const headPts = `${tipX.toFixed(1)},${cy.toFixed(1)} ${(tipX - dir * 8).toFixed(1)},${(cy - 4.2).toFixed(1)} ${(tipX - dir * 8).toFixed(1)},${(cy + 4.2).toFixed(1)}`;
                            return (
                              <g>
                                <line
                                  x1={tailX}
                                  y1={cy}
                                  x2={tipX - dir * 6}
                                  y2={cy}
                                  className={styles.pushArrow}
                                />
                                <polygon
                                  points={headPts}
                                  className={styles.pushArrowHead}
                                />
                              </g>
                            );
                          })()}
                        <circle
                          cx={sxSide(snap.x)}
                          cy={szSide(effectiveParams.zC)}
                          r="9"
                          className={styles.comDot}
                        />
                        <text
                          x={sxSide(snap.x)}
                          y={szSide(effectiveParams.zC) - 14}
                          textAnchor="middle"
                          className={styles.svgTextBlue}>
                          CoM
                        </text>

                        {/* Staggered ground projection markers (zero overlap) */}
                        <line
                          x1={sxSide(snap.copX)}
                          y1={sideView.groundY}
                          x2={sxSide(snap.copX)}
                          y2={sideView.groundY + 14}
                          className={styles.copCmpLink}
                        />
                        <rect
                          x={sxSide(snap.copX) - 3.8}
                          y={sideView.groundY - 3.8}
                          width="7.6"
                          height="7.6"
                          className={styles.copDot}
                        />
                        <text
                          x={sxSide(snap.copX)}
                          y={sideView.groundY + 25}
                          textAnchor="middle"
                          className={styles.svgTextGreen}>
                          ZMP/CoP
                        </text>

                        <line
                          x1={sxSide(snap.cmpX)}
                          y1={sideView.groundY}
                          x2={sxSide(snap.cmpX)}
                          y2={sideView.groundY + 34}
                          className={styles.cmpRay}
                        />
                        <circle
                          cx={sxSide(snap.cmpX)}
                          cy={sideView.groundY}
                          r="3.2"
                          className={styles.cmpDot}
                        />
                        <text
                          x={sxSide(snap.cmpX)}
                          y={sideView.groundY + 45}
                          textAnchor="middle"
                          className={styles.svgTextDanger}>
                          CMP
                        </text>

                        <line
                          x1={sxSide(snap.xiX)}
                          y1={sideView.groundY}
                          x2={sxSide(snap.xiX)}
                          y2={sideView.groundY + 52}
                          className={styles.comDcmLink}
                        />
                        <circle
                          cx={sxSide(snap.xiX)}
                          cy={sideView.groundY}
                          r="4"
                          className={styles.dcmDot}
                        />
                        <text
                          x={sxSide(snap.xiX)}
                          y={sideView.groundY + 63}
                          textAnchor="middle"
                          className={styles.svgTextAmber}>
                          ICP
                        </text>

                        <text
                          x={sxSide(snap.stanceX)}
                          y={sideView.groundY - 22}
                          textAnchor="middle"
                          className={styles.svgTextMuted}>
                          {t.svgTagAnkle}
                        </text>
                      </g>
                    )}

                    <text
                      x={SIDE_W - SIDE_PAD_R}
                      y={SIDE_H - 6}
                      textAnchor="end"
                      className={styles.svgText}>
                      {t.svgTagFwd}
                    </text>
                    <text
                      x={SIDE_PAD_L - 6}
                      y={SIDE_PAD_T - 10}
                      textAnchor="end"
                      className={styles.svgText}>
                      z (m)
                    </text>
                  </svg>
                </div>

                <div className={styles.legendRow}>
                  <span>
                    <i className={`${styles.swatch} ${styles.swatchSwingArc}`} />
                    {t.legendSwingArc}
                  </span>
                  <span>
                    <i className={`${styles.swatch} ${styles.swatchPush}`} />
                    {t.legendPush}
                  </span>
                </div>
              </div>
            </div>

            {/* SVG #3: Synchronized Diagnostic Time-Series */}
            <div className={styles.chartBlock}>
              <div className={styles.chartHeader}>
                <h4 className={styles.panelTitle}>
                  <Activity size={15} aria-hidden="true" />
                  {t.seriesHeading}
                </h4>
                <span className={styles.tagPill}>
                  {axisKey === 'x' ? t.seriesAxisX : t.seriesAxisY}
                </span>
              </div>
              <div className={styles.svgFrame}>
                <svg
                  className={styles.seriesSvg}
                  viewBox={`0 0 ${SER_W} ${SER_H}`}
                  role="img"
                  aria-label={t.seriesAriaLabel}
                  onPointerDown={e => {
                    draggingRef.current = true;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    scrubFromClientX(e.clientX, e.currentTarget);
                  }}
                  onPointerMove={e => {
                    if (draggingRef.current) {
                      scrubFromClientX(e.clientX, e.currentTarget);
                    }
                  }}
                  onPointerUp={() => {
                    draggingRef.current = false;
                  }}
                  onPointerCancel={() => {
                    draggingRef.current = false;
                  }}>
                  {/* Time grid */}
                  {timeTicks.map(sec => (
                    <g key={`st-${sec}`}>
                      <line
                        x1={txSer(sec)}
                        y1={serTopY1}
                        x2={txSer(sec)}
                        y2={serBotY2}
                        className={styles.gridLine}
                      />
                      <text
                        x={txSer(sec)}
                        y={SER_H - 8}
                        textAnchor="middle"
                        className={styles.axisLabel}>
                        {sec}s
                      </text>
                    </g>
                  ))}

                  {/* Shaded swing intervals */}
                  {swingIntervals.map((iv, idx) => (
                    <g key={`sw-${idx}`}>
                      <rect
                        x={txSer(iv.t0)}
                        y={serTopY1}
                        width={Math.max(1, txSer(iv.t1) - txSer(iv.t0))}
                        height={serTopY2 - serTopY1}
                        className={styles.swingShade}
                      />
                      <rect
                        x={txSer(iv.t0)}
                        y={serBotY1}
                        width={Math.max(1, txSer(iv.t1) - txSer(iv.t0))}
                        height={serBotY2 - serBotY1}
                        className={styles.swingShade}
                      />
                    </g>
                  ))}

                  {/* Subplot frames */}
                  <rect
                    x={SER_PAD_L}
                    y={serTopY1}
                    width={SER_PLOT_W}
                    height={serTopY2 - serTopY1}
                    fill="none"
                    stroke="var(--site-border)"
                  />
                  <rect
                    x={SER_PAD_L}
                    y={serBotY1}
                    width={SER_PLOT_W}
                    height={serBotY2 - serBotY1}
                    fill="none"
                    stroke="var(--site-border)"
                  />

                  {/* Titles & Y ticks */}
                  <text
                    x={SER_PAD_L}
                    y={14}
                    className={styles.svgText}>
                    {axisKey === 'x' ? t.seriesAxisX : t.seriesAxisY}
                  </text>
                  <text
                    x={SER_PAD_L - 6}
                    y={serTopY1 + 8}
                    textAnchor="end"
                    className={styles.axisLabel}>
                    {fmt(seriesScales.hi, 2)}
                  </text>
                  <text
                    x={SER_PAD_L - 6}
                    y={serTopY2}
                    textAnchor="end"
                    className={styles.axisLabel}>
                    {fmt(seriesScales.lo, 2)}
                  </text>

                  {/* Support polygon reference bounds */}
                  <line
                    x1={SER_PAD_L}
                    y1={yTopSer(seriesScales.rect0Max)}
                    x2={SER_PAD_L + SER_PLOT_W}
                    y2={yTopSer(seriesScales.rect0Max)}
                    className={styles.supportBoundLine}
                  />
                  <line
                    x1={SER_PAD_L}
                    y1={yTopSer(seriesScales.rect0Min)}
                    x2={SER_PAD_L + SER_PLOT_W}
                    y2={yTopSer(seriesScales.rect0Min)}
                    className={styles.supportBoundLine}
                  />

                  {/* Upper subplot curves */}
                  <polyline points={comSerPts} className={styles.curveCom} />
                  <polyline points={dcmSerPts} className={styles.curveDcm} />
                  <polyline points={copSerPts} className={styles.curveCop} />
                  <polyline points={cmpSerPts} className={styles.curveCmp} />

                  {/* Lower subplot: friction utilization & angular momentum % */}
                  <text
                    x={SER_PAD_L}
                    y={serBotY1 - 8}
                    className={styles.svgText}>
                    {t.seriesSubUtil}
                  </text>
                  <text
                    x={SER_PAD_L - 6}
                    y={serBotY1 + 8}
                    textAnchor="end"
                    className={styles.axisLabel}>
                    {fmt(seriesScales.maxUtil, 1)}
                  </text>
                  <text
                    x={SER_PAD_L - 6}
                    y={serBotY2}
                    textAnchor="end"
                    className={styles.axisLabel}>
                    0
                  </text>
                  <text
                    x={SER_PAD_L + SER_PLOT_W + 6}
                    y={serBotY1 + 8}
                    textAnchor="start"
                    className={styles.axisLabel}>
                    100%
                  </text>
                  <text
                    x={SER_PAD_L + SER_PLOT_W + 6}
                    y={serBotY2}
                    textAnchor="start"
                    className={styles.axisLabel}>
                    0%
                  </text>

                  {/* η = 1.0 limit line */}
                  <line
                    x1={SER_PAD_L}
                    y1={yUtilSer(1.0)}
                    x2={SER_PAD_L + SER_PLOT_W}
                    y2={yUtilSer(1.0)}
                    className={styles.limitLine}
                  />
                  <text
                    x={SER_PAD_L + SER_PLOT_W - 4}
                    y={yUtilSer(1.0) - 4}
                    textAnchor="end"
                    className={styles.svgTextDanger}>
                    {t.svgTagLimit}
                  </text>

                  <polyline points={utilSerPts} className={styles.curveUtil} />
                  <polyline points={momSerPts} className={styles.curveMom} />

                  {/* Cursor vertical line */}
                  {snap && (
                    <g>
                      <line
                        x1={txSer(snap.t)}
                        y1={serTopY1}
                        x2={txSer(snap.t)}
                        y2={serBotY2}
                        className={styles.cursorLine}
                      />
                      <circle
                        cx={txSer(snap.t)}
                        cy={yTopSer(axisKey === 'x' ? snap.x : snap.y)}
                        r="3.5"
                        className={styles.comDot}
                      />
                      <circle
                        cx={txSer(snap.t)}
                        cy={yTopSer(axisKey === 'x' ? snap.xiX : snap.xiY)}
                        r="3.2"
                        className={styles.dcmDot}
                      />
                      <circle
                        cx={txSer(snap.t)}
                        cy={yUtilSer(snap.frictionUtil)}
                        r="3.2"
                        className={styles.cursorDot}
                      />
                    </g>
                  )}
                </svg>
              </div>

              <div className={styles.legendRow}>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchCom}`} />
                  {t.legendCom}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchDcm}`} />
                  {t.legendDcm}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchCop}`} />
                  {t.legendCop}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchCmp}`} />
                  {t.legendCmp}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchUtil}`} />
                  {t.legendUtil}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchMom}`} />
                  {t.legendMomentum}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchSwingShade}`} />
                  {t.legendSwingShade}
                </span>
              </div>
            </div>

            {/* Scrubber & Snapshot Readout */}
            <div className={styles.scrubberRow}>
              <div className={styles.sliderHead}>
                <label htmlFor={`${baseId}-cursor`}>{t.cursorLabel}</label>
                <span className={styles.sliderValue}>
                  {snap ? `${fmt(snap.t, 3)} s / ${fmt(maxTimeS, 2)} s` : '0.000 s'}
                </span>
              </div>
              <input
                id={`${baseId}-cursor`}
                type="range"
                min="0"
                max={maxTick}
                step="1"
                value={safeTick}
                onChange={e => {
                  setPlaying(false);
                  setCursorTick(Number.parseInt(e.target.value, 10));
                }}
              />
              {snap && (
                <dl className={styles.snapGrid}>
                  <div>
                    <dt>{t.snapTime}</dt>
                    <dd>
                      {fmt(snap.t, 3)} s · {t.strategies[snap.strategy]}
                    </dd>
                  </div>
                  <div>
                    <dt>{t.snapCom}</dt>
                    <dd>
                      ({fmt(snap.x, 3)}, {fmt(snap.y, 3)}) m
                    </dd>
                  </div>
                  <div>
                    <dt>{t.snapDcm}</dt>
                    <dd>
                      ({fmt(snap.xiX, 3)}, {fmt(snap.xiY, 3)}) m
                    </dd>
                  </div>
                  <div>
                    <dt>{t.snapCop}</dt>
                    <dd>
                      {fmt(axisKey === 'x' ? snap.copX : snap.copY, 3)} /{' '}
                      {fmt(axisKey === 'x' ? snap.cmpX : snap.cmpY, 3)} m
                    </dd>
                  </div>
                  <div>
                    <dt>{t.snapFriction}</dt>
                    <dd className={snap.frictionViolated ? styles.valDanger : ''}>
                      {fmt(snap.frictionUtil, 3)}
                    </dd>
                  </div>
                  <div>
                    <dt>{t.snapMomentum}</dt>
                    <dd>
                      ({fmt(snap.lX, 3)}, {fmt(snap.lY, 3)})
                    </dd>
                  </div>
                </dl>
              )}
            </div>
          </div>
        </div>
      </div>
    </figure>
  );
}
