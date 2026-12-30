import React, {useEffect, useId, useMemo, useRef, useState} from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  RotateCcw,
  Scale,
  ShieldCheck,
  SkipForward,
  Sliders,
} from 'lucide-react';
import {bimanualPlaygroundText} from './messages';
import {
  ALL_MODES,
  DEFAULT_PARAMS,
  SCENARIO_ORDER,
  clamp,
  createPresetConfig,
  runDualityAndScaling,
  runPlaygroundSimulation,
  type PlaygroundConfig,
  type ScenarioPresetId,
  type TraceSample,
} from './simulation';
import styles from './styles.module.css';

// SVG #1: Front x-z view (isotropic SCALE_X === SCALE_Z)
const FRONT_W = 430;
const FRONT_H = 330;
const FRONT_PAD_L = 42;
const FRONT_PAD_R = 18;
const FRONT_PAD_T = 20;
const FRONT_PAD_B = 34;

// SVG #2: Coulomb friction cone phase plot
const CONE_W = 356;
const CONE_H = 330;
const CONE_PAD_L = 48;
const CONE_PAD_R = 18;
const CONE_PAD_T = 24;
const CONE_PAD_B = 38;

// SVG #3: Synchronized 3-track diagnostic time-series
const SER_W = 640;
const SER_H = 368;
const SER_PAD_L = 56;
const SER_PAD_R = 52;
const SER_PLOT_W = SER_W - SER_PAD_L - SER_PAD_R;

const FN_Y1 = 24;
const FN_Y2 = 118;
const UT_Y1 = 148;
const UT_Y2 = 224;
const CS_Y1 = 254;
const CS_Y2 = 332;

const DT_S = 0.002;
const HALF_BOX = 0.2;

function fmt(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '∞';
  return value.toFixed(digits);
}

function fmtSci(value: number): string {
  if (!Number.isFinite(value)) return '∞';
  return value.toExponential(2);
}

function defaultCursorTick(preset: ScenarioPresetId, ticks: number): number {
  if (ticks <= 1) return 0;
  switch (preset) {
    case 'nominal':
      return Math.min(ticks - 1, 375);
    case 'slip_low_grip':
      return Math.min(ticks - 1, 24);
    case 'slip_rescue':
      return Math.min(ticks - 1, 14);
    case 'overlimit_cmd_95n':
      return Math.min(ticks - 1, 375);
    case 'overlimit_bias_2mm':
      return 0;
    case 'tensile_separation':
      return Math.min(ticks - 1, 8);
    case 'disturbance_recovery':
      return Math.min(ticks - 1, 310);
  }
}

function buildIntervals(
  samples: readonly TraceSample[],
  pred: (s: TraceSample) => boolean,
): {t0: number; t1: number}[] {
  const out: {t0: number; t1: number}[] = [];
  let start: number | null = null;
  for (const s of samples) {
    if (pred(s) && start === null) {
      start = s.t;
    } else if (!pred(s) && start !== null) {
      out.push({t0: start, t1: s.t});
      start = null;
    }
  }
  if (start !== null && samples.length > 0) {
    out.push({t0: start, t1: samples[samples.length - 1].t});
  }
  return out;
}

function scaledForceLen(forceN: number): number {
  const mag = Math.abs(forceN);
  if (mag < 0.25) return 0;
  if (mag <= 60) {
    return clamp(10 + (mag / 60) * 28, 10, 38);
  }
  // Gently compress spikes > 60 N (e.g. 195 N rigid peak) so arrows stay framed.
  return clamp(38 + Math.sqrt(mag - 60) * 1.4, 38, 56);
}

function projectBoxPoint(
  center: readonly [number, number, number],
  rot: readonly (readonly number[])[],
  local: readonly [number, number, number],
): [number, number] {
  const wx =
    center[0] + rot[0][0] * local[0] + rot[0][1] * local[1] + rot[0][2] * local[2];
  const wz =
    center[2] + rot[2][0] * local[0] + rot[2][1] * local[1] + rot[2][2] * local[2];
  return [wx, wz];
}

function arrowHeadPoints(
  tipX: number,
  tipY: number,
  dirX: number,
  dirY: number,
  len = 7,
  halfW = 3.8,
): string {
  const px = -dirY;
  const py = dirX;
  const baseX = tipX - dirX * len;
  const baseY = tipY - dirY * len;
  return `${tipX.toFixed(1)},${tipY.toFixed(1)} ${(baseX + px * halfW).toFixed(1)},${(baseY + py * halfW).toFixed(1)} ${(baseX - px * halfW).toFixed(1)},${(baseY - py * halfW).toFixed(1)}`;
}

export default function BimanualImpedancePlayground(): React.JSX.Element {
  const t = bimanualPlaygroundText();
  const baseId = useId().replace(/:/g, '');
  const dualityPanelId = `${baseId}-duality-panel`;
  const draggingRef = useRef(false);

  const [preset, setPreset] = useState<ScenarioPresetId>('disturbance_recovery');
  const [config, setConfig] = useState<PlaygroundConfig>(() =>
    createPresetConfig('disturbance_recovery'),
  );
  const [cursorTick, setCursorTick] = useState<number>(310);
  const [playing, setPlaying] = useState<boolean>(false);
  const [dualityOpen, setDualityOpen] = useState<boolean>(false);

  const result = useMemo(() => runPlaygroundSimulation(config), [config]);
  const duality = useMemo(() => runDualityAndScaling(), []);
  const maxTick = Math.max(0, result.trajectory.length - 1);
  const safeTick = clamp(cursorTick, 0, maxTick);
  const snap = result.trajectory[safeTick];

  useEffect(() => {
    setCursorTick(prev =>
      Math.min(prev, Math.max(0, result.trajectory.length - 1)),
    );
  }, [result.trajectory.length]);

  useEffect(() => {
    if (!playing) return;
    let rafId = 0;
    let lastTs = 0;
    let accumS = 0;
    const speed = result.dropped && maxTick < 100 ? 0.08 : 0.4;
    const stepFrame = (ts: number) => {
      if (lastTs === 0) lastTs = ts;
      const elapsedS = Math.min(0.05, (ts - lastTs) / 1000) * speed;
      lastTs = ts;
      accumS += elapsedS;
      const tickDelta = Math.floor(accumS / DT_S);
      if (tickDelta > 0) {
        accumS -= tickDelta * DT_S;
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
  }, [playing, maxTick, result.dropped]);

  const selectPreset = (nextPreset: ScenarioPresetId) => {
    setPlaying(false);
    setPreset(nextPreset);
    const nextCfg = createPresetConfig(nextPreset);
    setConfig(nextCfg);
    const preview = runPlaygroundSimulation(nextCfg);
    setCursorTick(defaultCursorTick(nextPreset, preview.trajectory.length));
  };

  const updateField = <K extends keyof PlaygroundConfig>(
    key: K,
    value: PlaygroundConfig[K],
  ) => {
    setConfig(prev => ({...prev, [key]: value}));
  };

  const handleTogglePlay = () => {
    if (!playing && safeTick >= maxTick) {
      setCursorTick(0);
    }
    setPlaying(prev => !prev);
  };

  const handleStepForward = () => {
    setPlaying(false);
    const stride = Math.round(0.02 / DT_S);
    setCursorTick(prev =>
      prev >= maxTick ? 0 : Math.min(maxTick, prev + stride),
    );
  };

  const handleReset = () => {
    selectPreset(preset);
  };

  const muK = config.muStatic * DEFAULT_PARAMS.muKineticRatio;
  const maxTimeS = Math.max(
    DT_S,
    result.trajectory.length > 0
      ? result.trajectory[result.trajectory.length - 1].t
      : 2.5,
  );
  const hasBiasNow =
    Math.abs(config.biasXMm) > 1e-9 ||
    Math.abs(config.biasYMm) > 1e-9 ||
    Math.abs(config.biasZMm) > 1e-9;
  const hasDistNow =
    Math.abs(config.distForceXN) > 1e-9 ||
    Math.abs(config.distForceYN) > 1e-9 ||
    Math.abs(config.distForceZN) > 1e-9 ||
    Math.abs(config.distTorqueXNm) > 1e-9 ||
    Math.abs(config.distTorqueYNm) > 1e-9 ||
    Math.abs(config.distTorqueZNm) > 1e-9;

  // Status badge logic
  const statusBadge = result.dropped
    ? {
        cls: styles.badgeDanger,
        icon: <AlertOctagon size={15} aria-hidden="true" />,
        label: result.separated
          ? t.badgeSeparatedDrop
          : result.dropReason === 'slip_exceeded'
            ? t.badgeSlipDrop
            : t.badgeObjectDrop,
      }
    : result.overlimit
      ? {
          cls: styles.badgeDanger,
          icon: <AlertTriangle size={15} aria-hidden="true" />,
          label: t.badgeOverlimit,
        }
      : result.adaptiveTicks > 0 && result.slipViolated
        ? {
            cls: styles.badgeWarn,
            icon: <ShieldCheck size={15} aria-hidden="true" />,
            label: t.badgeRescueOk,
          }
        : result.slipViolated
          ? {
              cls: styles.badgeWarn,
              icon: <AlertTriangle size={15} aria-hidden="true" />,
              label: t.badgeSlipRecovered,
            }
          : result.clampTicks > 0
            ? {
                cls: styles.badgeSuccess,
                icon: <ShieldCheck size={15} aria-hidden="true" />,
                label: t.badgeClampedOk,
              }
            : {
                cls: styles.badgeSuccess,
                icon: <ShieldCheck size={15} aria-hidden="true" />,
                label: t.badgeOk,
              };

  // =========================================================================
  // SVG #1: Front x-z isotropic grasp & contact force view
  // =========================================================================
  const frontPlotW = FRONT_W - FRONT_PAD_L - FRONT_PAD_R;
  const frontPlotH = FRONT_H - FRONT_PAD_T - FRONT_PAD_B;
  const frontView = useMemo(() => {
    let xMin = -0.46;
    let xMax = 0.8;
    let zMin = -0.02;
    let zMax = 1.02;
    for (const s of result.trajectory) {
      xMin = Math.min(xMin, s.posW[0] - 0.34);
      xMax = Math.max(xMax, s.posW[0] + 0.34);
      zMin = Math.min(zMin, s.posW[2] - 0.28);
      zMax = Math.max(zMax, s.posW[2] + 0.28);
    }
    const spanX = Math.max(1.0, xMax - xMin);
    const spanZ = Math.max(0.95, zMax - zMin);
    const meterScale = Math.min(frontPlotW / spanX, frontPlotH / spanZ);
    return {
      meterScale,
      midX: 0.5 * (xMin + xMax),
      midZ: 0.5 * (zMin + zMax),
    };
  }, [result.trajectory, frontPlotW, frontPlotH]);

  const fx = (wx: number) =>
    FRONT_PAD_L + frontPlotW * 0.5 + (wx - frontView.midX) * frontView.meterScale;
  const fz = (wz: number) =>
    FRONT_PAD_T + frontPlotH * 0.5 - (wz - frontView.midZ) * frontView.meterScale;

  const desTrailPts = useMemo(() => {
    const stride = Math.max(1, Math.floor(result.trajectory.length / 80));
    return result.trajectory
      .filter((_, idx) => idx % stride === 0 || idx === result.trajectory.length - 1)
      .map(s => `${fx(s.desW[0]).toFixed(1)},${fz(s.desW[2]).toFixed(1)}`)
      .join(' ');
  }, [result.trajectory, frontView]);

  const frontGridXs = [-0.4, -0.2, 0.0, 0.2, 0.4, 0.6, 0.8];
  const frontGridZs = [0.0, 0.2, 0.4, 0.6, 0.8, 1.0];

  // =========================================================================
  // SVG #2: Dual-arm Coulomb friction cone phase plot
  // =========================================================================
  const conePlotW = CONE_W - CONE_PAD_L - CONE_PAD_R;
  const conePlotH = CONE_H - CONE_PAD_T - CONE_PAD_B;

  const coneBounds = useMemo(() => {
    const hasNeg = result.minNormalForceN < -0.5;
    const xMin = hasNeg ? Math.min(-18, result.minNormalForceN * 1.1) : -6;
    const xMax = Math.max(
      config.fIntMaxN * 1.2,
      result.maxNormalForceN * 1.08,
      45,
    );
    let maxFt = config.muStatic * Math.min(xMax, config.fIntMaxN) * 1.18;
    for (const s of result.trajectory) {
      if (Number.isFinite(s.ftLeftN)) maxFt = Math.max(maxFt, s.ftLeftN * 1.15);
      if (Number.isFinite(s.ftRightN)) maxFt = Math.max(maxFt, s.ftRightN * 1.15);
    }
    const yMax = Math.max(25, Math.ceil(maxFt / 5) * 5);
    return {xMin, xMax, yMax};
  }, [result, config.fIntMaxN, config.muStatic]);

  const cxCone = (fn: number) =>
    CONE_PAD_L +
    ((clamp(fn, coneBounds.xMin, coneBounds.xMax) - coneBounds.xMin) /
      (coneBounds.xMax - coneBounds.xMin)) *
      conePlotW;
  const cyCone = (ft: number) =>
    CONE_PAD_T +
    conePlotH -
    (clamp(ft, 0, coneBounds.yMax) / coneBounds.yMax) * conePlotH;

  const coneStride = Math.max(1, Math.floor(result.trajectory.length / 180));
  const coneTrailL = useMemo(
    () =>
      result.trajectory
        .slice(0, safeTick + 1)
        .filter((_, idx) => idx % coneStride === 0 || idx === safeTick)
        .map(s => `${cxCone(s.fnLeftN).toFixed(1)},${cyCone(s.ftLeftN).toFixed(1)}`)
        .join(' '),
    [result.trajectory, safeTick, coneStride, coneBounds],
  );
  const coneTrailR = useMemo(
    () =>
      result.trajectory
        .slice(0, safeTick + 1)
        .filter((_, idx) => idx % coneStride === 0 || idx === safeTick)
        .map(
          s => `${cxCone(s.fnRightN).toFixed(1)},${cyCone(s.ftRightN).toFixed(1)}`,
        )
        .join(' '),
    [result.trajectory, safeTick, coneStride, coneBounds],
  );

  // Compute static & kinetic cone endpoints clipped to viewport
  const coneStaticEndFn = Math.min(
    coneBounds.xMax,
    coneBounds.yMax / Math.max(config.muStatic, 1e-6),
  );
  const coneKineticEndFn = Math.min(
    coneBounds.xMax,
    coneBounds.yMax / Math.max(muK, 1e-6),
  );
  const stickPolyFn = Math.min(config.fIntMaxN, coneStaticEndFn);
  const stickPolyPts = [
    `${cxCone(0).toFixed(1)},${cyCone(0).toFixed(1)}`,
    `${cxCone(config.fIntMaxN).toFixed(1)},${cyCone(0).toFixed(1)}`,
    `${cxCone(config.fIntMaxN).toFixed(1)},${cyCone(Math.min(coneBounds.yMax, config.muStatic * config.fIntMaxN)).toFixed(1)}`,
    ...(stickPolyFn < config.fIntMaxN
      ? [`${cxCone(stickPolyFn).toFixed(1)},${cyCone(coneBounds.yMax).toFixed(1)}`]
      : []),
  ].join(' ');

  const coneXTicks = useMemo(() => {
    const span = coneBounds.xMax - coneBounds.xMin;
    const step = span > 180 ? 50 : span > 90 ? 25 : 15;
    const arr: number[] = [];
    for (
      let v = Math.ceil(coneBounds.xMin / step) * step;
      v <= coneBounds.xMax + 1e-6;
      v += step
    ) {
      arr.push(v);
    }
    if (!arr.includes(0) && coneBounds.xMin <= 0 && coneBounds.xMax >= 0) {
      arr.push(0);
      arr.sort((a, b) => a - b);
    }
    return arr;
  }, [coneBounds]);

  const coneYTicks = useMemo(() => {
    const step = coneBounds.yMax > 80 ? 25 : coneBounds.yMax > 45 ? 15 : 10;
    const arr: number[] = [];
    for (let v = 0; v <= coneBounds.yMax + 1e-6; v += step) arr.push(v);
    return arr;
  }, [coneBounds.yMax]);

  // =========================================================================
  // SVG #3: Synchronized 3-subplot diagnostic time-series
  // =========================================================================
  const seriesStride = Math.max(1, Math.floor(result.trajectory.length / 260));
  const sampled = useMemo(() => {
    const out = result.trajectory.filter((_, idx) => idx % seriesStride === 0);
    const last = result.trajectory[result.trajectory.length - 1];
    if (last && out[out.length - 1] !== last) out.push(last);
    return out;
  }, [result.trajectory, seriesStride]);

  const fnMin = Math.min(0, result.minNormalForceN * 1.05);
  const fnMax = Math.max(
    config.fIntMaxN * 1.15,
    result.maxNormalForceN * 1.06,
    45,
  );
  const utilCap = useMemo(() => {
    let maxFin = 1.6;
    for (const s of result.trajectory) {
      if (Number.isFinite(s.utilMax)) {
        maxFin = Math.max(maxFin, s.utilMax * 1.1);
      }
    }
    return Math.min(5.0, Math.max(2.0, Math.ceil(maxFin * 2) / 2));
  }, [result.trajectory]);
  const utilWasCapped =
    !Number.isFinite(result.maxFrictionUtil) ||
    result.maxFrictionUtil > utilCap + 1e-9;

  const slipDisplayMaxMm = Math.max(
    32,
    Math.ceil((result.maxSlipDispM * 1000 * 1.12) / 5) * 5,
  );

  const txSer = (tS: number) =>
    SER_PAD_L + (clamp(tS, 0, maxTimeS) / maxTimeS) * SER_PLOT_W;
  const yFn = (val: number) =>
    FN_Y2 -
    ((clamp(val, fnMin, fnMax) - fnMin) / Math.max(1e-6, fnMax - fnMin)) *
      (FN_Y2 - FN_Y1);
  const yUtil = (u: number) =>
    UT_Y2 -
    (clamp(Number.isFinite(u) ? u : utilCap, 0, utilCap) / utilCap) *
      (UT_Y2 - UT_Y1);
  const yAlpha = (a: number) => CS_Y2 - clamp(a, 0, 1) * (CS_Y2 - CS_Y1);
  const ySlip = (mm: number) =>
    CS_Y2 - (clamp(mm, 0, slipDisplayMaxMm) / slipDisplayMaxMm) * (CS_Y2 - CS_Y1);

  const fnLPts = sampled
    .map(s => `${txSer(s.t).toFixed(1)},${yFn(s.fnLeftN).toFixed(1)}`)
    .join(' ');
  const fnRPts = sampled
    .map(s => `${txSer(s.t).toFixed(1)},${yFn(s.fnRightN).toFixed(1)}`)
    .join(' ');
  const gripPts = sampled
    .map(s => `${txSer(s.t).toFixed(1)},${yFn(s.fGripStateN).toFixed(1)}`)
    .join(' ');
  const utilPts = sampled
    .map(s => `${txSer(s.t).toFixed(1)},${yUtil(s.utilMax).toFixed(1)}`)
    .join(' ');
  const alphaPts = sampled
    .map(s => `${txSer(s.t).toFixed(1)},${yAlpha(s.clampAlpha).toFixed(1)}`)
    .join(' ');
  const slipPts = sampled
    .map(
      s => `${txSer(s.t).toFixed(1)},${ySlip(s.slipDispM * 1000).toFixed(1)}`,
    )
    .join(' ');

  const distIntervals = useMemo(
    () =>
      buildIntervals(
        result.trajectory,
        s =>
          Math.abs(s.fExtW[0]) > 1e-6 ||
          Math.abs(s.fExtW[1]) > 1e-6 ||
          Math.abs(s.fExtW[2]) > 1e-6 ||
          Math.abs(s.mExtO[0]) > 1e-6 ||
          Math.abs(s.mExtO[1]) > 1e-6 ||
          Math.abs(s.mExtO[2]) > 1e-6,
      ),
    [result.trajectory],
  );
  const slipIntervals = useMemo(
    () =>
      buildIntervals(
        result.trajectory,
        s => s.separated || s.slipViolatedLeft || s.slipViolatedRight,
      ),
    [result.trajectory],
  );
  const clampIntervals = useMemo(
    () => buildIntervals(result.trajectory, s => s.clamped),
    [result.trajectory],
  );

  const timeTicks = useMemo(() => {
    const step = maxTimeS <= 0.12 ? 0.02 : maxTimeS <= 0.5 ? 0.1 : 0.5;
    const arr: number[] = [];
    for (let ts = 0; ts <= maxTimeS + 1e-6; ts += step) {
      arr.push(Number(ts.toFixed(3)));
    }
    return arr;
  }, [maxTimeS]);

  const scrubFromClientX = (clientX: number, target: SVGSVGElement) => {
    const rect = target.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((clientX - rect.left) / rect.width) * SER_W;
    const ratio = clamp((svgX - SER_PAD_L) / SER_PLOT_W, 0, 1);
    setPlaying(false);
    setCursorTick(Math.round(ratio * maxTick));
  };

  const handleSeriesKeyDown = (e: React.KeyboardEvent<SVGSVGElement>) => {
    const bigStep = Math.max(10, Math.round(maxTick * 0.05));
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setPlaying(false);
      setCursorTick(prev => Math.min(maxTick, prev + (e.shiftKey ? bigStep : 1)));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setPlaying(false);
      setCursorTick(prev => Math.max(0, prev - (e.shiftKey ? bigStep : 1)));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setPlaying(false);
      setCursorTick(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setPlaying(false);
      setCursorTick(maxTick);
    }
  };

  // Precompute front-view box & jaw geometry at current tick
  const frontGeom = useMemo(() => {
    if (!snap) return null;
    const cornersLocal: [number, number, number][] = [
      [-HALF_BOX, 0, -HALF_BOX],
      [HALF_BOX, 0, -HALF_BOX],
      [HALF_BOX, 0, HALF_BOX],
      [-HALF_BOX, 0, HALF_BOX],
    ];
    const boxPts = cornersLocal
      .map(c => {
        const [wx, wz] = projectBoxPoint(snap.posW, snap.rotWO, c);
        return `${fx(wx).toFixed(1)},${fz(wz).toFixed(1)}`;
      })
      .join(' ');

    // Face outward axes projected into x-z screen space
    const rot = snap.rotWO;
    const axisXX = rot[0][0];
    const axisXZ = rot[2][0];
    const axisZX = rot[0][2];
    const axisZZ = rot[2][2];
    const normXAxis = Math.hypot(axisXX, axisXZ) || 1;
    const uXX = axisXX / normXAxis;
    const uXZ = -axisXZ / normXAxis; // screen y is inverted
    const normZAxis = Math.hypot(axisZX, axisZZ) || 1;
    const uZX = axisZX / normZAxis;
    const uZZ = -axisZZ / normZAxis;

    const [lxW, lzW] = projectBoxPoint(snap.posW, rot, [-HALF_BOX, 0, 0]);
    const [rxW, rzW] = projectBoxPoint(snap.posW, rot, [HALF_BOX, 0, 0]);
    const lBaseX = fx(lxW);
    const lBaseY = fz(lzW);
    const rBaseX = fx(rxW);
    const rBaseY = fz(rzW);

    const gapPxL = snap.separatedLeft ? 15 : 0;
    const gapPxR = snap.separatedRight ? 15 : 0;
    const slipPxL = clamp((snap.slipDispLeftM / 0.03) * 20, 0, 20);
    const slipPxR = clamp((snap.slipDispRightM / 0.03) * 20, 0, 20);

    // Move jaw outward along -inward_normal on separation, upward on slip (box slides down)
    const jawLX = lBaseX - uXX * (gapPxL + 4) - uZX * slipPxL;
    const jawLY = lBaseY - uXZ * (gapPxL + 4) - uZZ * slipPxL;
    const jawRX = rBaseX + uXX * (gapPxR + 4) - uZX * slipPxR;
    const jawRY = rBaseY + uXZ * (gapPxR + 4) - uZZ * slipPxR;

    const boxAngleDeg = (-Math.atan2(rot[2][0], rot[0][0]) * 180) / Math.PI;
    const padHeightPx = clamp(0.18 * frontView.meterScale, 28, 52);

    const extFx = snap.fExtW[0];
    const extFy = snap.fExtW[1];
    const extFz = snap.fExtW[2];
    const extMagXZ = Math.hypot(extFx, extFz);
    const hasExtForce = Math.hypot(extFx, extFy, extFz) > 0.05;
    const hasExtTorqueY = Math.abs(snap.mExtO[1]) > 0.05;
    const hasBias = Math.hypot(snap.biasRO[0], snap.biasRO[1], snap.biasRO[2]) > 1e-5;

    return {
      boxPts,
      boxAngleDeg,
      padHeightPx,
      uXX,
      uXZ,
      uZX,
      uZZ,
      lBaseX,
      lBaseY,
      rBaseX,
      rBaseY,
      jawLX,
      jawLY,
      jawRX,
      jawRY,
      gapPxL,
      gapPxR,
      extFx,
      extFy,
      extFz,
      extMagXZ,
      hasExtForce,
      hasExtTorqueY,
      hasBias,
    };
  }, [snap, frontView]);

  const scaleBarM = 0.2;
  const scaleBarPx = scaleBarM * frontView.meterScale;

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
            className={`${styles.stateBadge} ${statusBadge.cls}`}
            role="status"
            aria-live="polite">
            {statusBadge.icon}
            {statusBadge.label}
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

        {/* Main 2-column Workspace */}
        <div className={styles.workspaceGrid}>
          {/* Left Controls */}
          <div className={styles.controlsCol}>
            <h4 className={styles.panelTitle}>
              <Sliders size={15} aria-hidden="true" />
              {t.paramsHeading}
            </h4>

            <div className={styles.controlGroup}>
              <span className={styles.miniLabel}>{t.modeLabel}</span>
              <div
                className={styles.segmentedRow3}
                role="group"
                aria-label={t.modeLabel}>
                {ALL_MODES.map(m => (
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

            <div className={styles.toggleBlock}>
              <label
                className={`${styles.toggleRow} ${config.mode !== 'impedance_protected' ? styles.toggleRowDisabled : ''}`}
                htmlFor={`${baseId}-adaptive`}>
                <input
                  id={`${baseId}-adaptive`}
                  type="checkbox"
                  checked={config.adaptiveSqueeze}
                  disabled={config.mode !== 'impedance_protected'}
                  aria-describedby={`${baseId}-adaptive-hint`}
                  onChange={e => updateField('adaptiveSqueeze', e.target.checked)}
                />
                <span>{t.adaptiveToggle}</span>
              </label>
              <p className={styles.fieldHint} id={`${baseId}-adaptive-hint`}>
                {t.adaptiveHint}
              </p>
            </div>

            <div className={styles.sliderList}>
              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-fgrip`}>{t.fGripLabel}</label>
                  <span
                    className={`${styles.sliderValue} ${config.fGripDesN > config.fIntMaxN ? styles.valWarn : ''}`}>
                    {fmt(config.fGripDesN, 0)} N
                  </span>
                </div>
                <input
                  id={`${baseId}-fgrip`}
                  type="range"
                  min="0"
                  max="120"
                  step="1"
                  value={config.fGripDesN}
                  onChange={e =>
                    updateField('fGripDesN', Number.parseFloat(e.target.value))
                  }
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-fmax`}>{t.fIntMaxLabel}</label>
                  <span className={styles.sliderValue}>
                    {fmt(config.fIntMaxN, 0)} N
                  </span>
                </div>
                <input
                  id={`${baseId}-fmax`}
                  type="range"
                  min="15"
                  max="120"
                  step="1"
                  value={config.fIntMaxN}
                  onChange={e =>
                    updateField('fIntMaxN', Number.parseFloat(e.target.value))
                  }
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-mu`}>{t.muStaticLabel}</label>
                  <span className={styles.sliderValue}>
                    {fmt(config.muStatic, 2)}
                  </span>
                </div>
                <input
                  id={`${baseId}-mu`}
                  type="range"
                  min="0.1"
                  max="1.2"
                  step="0.01"
                  value={config.muStatic}
                  aria-describedby={`${baseId}-mu-hint`}
                  onChange={e =>
                    updateField('muStatic', Number.parseFloat(e.target.value))
                  }
                />
                <p className={styles.fieldHint} id={`${baseId}-mu-hint`}>
                  {t.muKineticPrefix} = {fmt(muK, 3)}
                </p>
              </div>
            </div>

            {/* Slave-arm 3D calibration bias */}
            <div className={styles.vectorSection}>
              <div className={styles.groupHeaderRow}>
                <span className={styles.miniLabel}>{t.biasGroupLabel}</span>
                <span className={styles.miniWindow}>
                  {t.biasWindowLabel} [{fmt(config.biasStartS, 1)},{' '}
                  {fmt(config.biasEndS, 1)}) s
                </span>
              </div>
              <div className={styles.triGrid}>
                {(
                  [
                    ['biasXMm', t.biasXLabel, `${baseId}-bx`],
                    ['biasYMm', t.biasYLabel, `${baseId}-by`],
                    ['biasZMm', t.biasZLabel, `${baseId}-bz`],
                  ] as const
                ).map(([key, label, id]) => (
                  <div className={styles.miniSliderRow} key={key}>
                    <div className={styles.miniSliderHead}>
                      <label htmlFor={id}>{label}</label>
                      <span
                        className={`${styles.miniSliderVal} ${Math.abs(config[key]) > 0.05 ? styles.valWarn : ''}`}>
                        {config[key] > 0 ? '+' : ''}
                        {fmt(config[key], 1)}
                      </span>
                    </div>
                    <input
                      id={id}
                      type="range"
                      min="-5"
                      max="5"
                      step="0.2"
                      value={config[key]}
                      onChange={e =>
                        updateField(key, Number.parseFloat(e.target.value))
                      }
                    />
                  </div>
                ))}
              </div>
              <p className={styles.fieldHint}>{t.biasHint}</p>
            </div>

            {/* External force pulse */}
            <div className={styles.vectorSection}>
              <div className={styles.groupHeaderRow}>
                <span className={styles.miniLabel}>{t.distForceGroupLabel}</span>
                <span className={styles.miniWindow}>
                  [{fmt(config.distStartS, 1)}, {fmt(config.distEndS, 1)}) s
                </span>
              </div>
              <div className={styles.triGrid}>
                {(
                  [
                    ['distForceXN', t.distForceXLabel, `${baseId}-fx`],
                    ['distForceYN', t.distForceYLabel, `${baseId}-fy`],
                    ['distForceZN', t.distForceZLabel, `${baseId}-fz`],
                  ] as const
                ).map(([key, label, id]) => (
                  <div className={styles.miniSliderRow} key={key}>
                    <div className={styles.miniSliderHead}>
                      <label htmlFor={id}>{label}</label>
                      <span className={styles.miniSliderVal}>
                        {fmt(config[key], 0)}
                      </span>
                    </div>
                    <input
                      id={id}
                      type="range"
                      min="-25"
                      max="25"
                      step="1"
                      value={config[key]}
                      onChange={e =>
                        updateField(key, Number.parseFloat(e.target.value))
                      }
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* External torque pulse */}
            <div className={styles.vectorSection}>
              <div className={styles.groupHeaderRow}>
                <span className={styles.miniLabel}>
                  {t.distTorqueGroupLabel}
                </span>
                <span className={styles.miniWindow}>
                  [{fmt(config.distStartS, 1)}, {fmt(config.distEndS, 1)}) s
                </span>
              </div>
              <div className={styles.triGrid}>
                {(
                  [
                    ['distTorqueXNm', t.distTorqueXLabel, `${baseId}-mx`],
                    ['distTorqueYNm', t.distTorqueYLabel, `${baseId}-my`],
                    ['distTorqueZNm', t.distTorqueZLabel, `${baseId}-mz`],
                  ] as const
                ).map(([key, label, id]) => (
                  <div className={styles.miniSliderRow} key={key}>
                    <div className={styles.miniSliderHead}>
                      <label htmlFor={id}>{label}</label>
                      <span className={styles.miniSliderVal}>
                        {fmt(config[key], 1)}
                      </span>
                    </div>
                    <input
                      id={id}
                      type="range"
                      min="-2.5"
                      max="2.5"
                      step="0.1"
                      value={config[key]}
                      onChange={e =>
                        updateField(key, Number.parseFloat(e.target.value))
                      }
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right Viewport */}
          <div className={styles.viewportCol}>
            {/* Alerts */}
            {(result.separated ||
              result.slipViolated ||
              result.overlimit ||
              snap?.clamped ||
              snap?.adaptiveActive) && (
              <div className={styles.alertStack} role="status" aria-live="polite">
                {result.separated && (
                  <div className={`${styles.alertBanner} ${styles.alertDanger}`}>
                    <AlertOctagon size={15} aria-hidden="true" />
                    <span>
                      <strong>{t.alertSepTitle}</strong>
                      {t.alertSepBody}
                    </span>
                  </div>
                )}
                {result.slipViolated && !result.separated && (
                  <div className={`${styles.alertBanner} ${styles.alertWarn}`}>
                    <AlertTriangle size={15} aria-hidden="true" />
                    <span>
                      <strong>{t.alertSlipTitle}</strong>
                      {t.alertSlipBody}
                    </span>
                  </div>
                )}
                {result.overlimit && (
                  <div className={`${styles.alertBanner} ${styles.alertDanger}`}>
                    <AlertTriangle size={15} aria-hidden="true" />
                    <span>
                      <strong>{t.alertOverlimitTitle}</strong>
                      {t.alertOverlimitBody}
                    </span>
                  </div>
                )}
                {snap?.clamped && (
                  <div className={`${styles.alertBanner} ${styles.alertInfo}`}>
                    <ShieldCheck size={15} aria-hidden="true" />
                    <span>
                      <strong>{t.alertClampTitle}</strong>
                      {t.alertClampBody} (α = {fmt(snap.clampAlpha, 3)})
                    </span>
                  </div>
                )}
                {snap?.adaptiveActive && (
                  <div className={`${styles.alertBanner} ${styles.alertWarn}`}>
                    <Activity size={15} aria-hidden="true" />
                    <span>
                      <strong>{t.alertAdaptiveTitle}</strong>
                      {t.alertAdaptiveBody} ({fmt(snap.fGripStateN, 2)} N)
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* KPI Strip */}
            <dl className={styles.kpiGrid}>
              <div className={styles.kpiCard}>
                <dt>{t.kpiOutcomeLabel}</dt>
                <dd
                  className={
                    result.dropped ? styles.valDanger : styles.valSafe
                  }>
                  {result.dropped
                    ? result.dropReason === 'slip_exceeded'
                      ? t.kpiOutcomeSlipDrop
                      : t.kpiOutcomeObjDrop
                    : t.kpiOutcomeOk}
                  <span className={styles.kpiSub}>
                    {result.ticks} {t.kpiTicksUnit} ·{' '}
                    {fmt(result.ticks * DT_S, 3)} s
                  </span>
                </dd>
              </div>

              <div className={styles.kpiCard}>
                <dt>{t.kpiNormalLabel}</dt>
                <dd
                  className={
                    result.overlimit || result.separated
                      ? styles.valDanger
                      : undefined
                  }>
                  {fmt(result.maxNormalForceN, 2)} /{' '}
                  {fmt(result.minNormalForceN, 2)} N
                  <span className={styles.kpiSub}>
                    {t.kpiLimitPrefix} {fmt(config.fIntMaxN, 0)} N
                  </span>
                </dd>
              </div>

              <div className={styles.kpiCard}>
                <dt>{t.kpiInternalLabel}</dt>
                <dd>
                  {config.mode === 'rigid_independent'
                    ? '—'
                    : `${fmt(result.maxInternalForceN, 2)} N`}
                  <span className={styles.kpiSub}>
                    {config.mode === 'rigid_independent'
                      ? t.kpiRigidNoNull
                      : `${result.clampTicks} ${t.kpiClampUnit}`}
                  </span>
                </dd>
              </div>

              <div className={styles.kpiCard}>
                <dt>{t.kpiFrictionLabel}</dt>
                <dd
                  className={
                    result.maxFrictionUtil > 1.0
                      ? styles.valDanger
                      : result.maxFrictionUtil > 0.85
                        ? styles.valWarn
                        : styles.valSafe
                  }>
                  {fmt(result.maxFrictionUtil, 3)} /{' '}
                  {fmt(result.maxSlipDispM * 1000, 1)} mm
                  <span className={styles.kpiSub}>
                    {result.slipTicks} {t.kpiSlipUnit}
                  </span>
                </dd>
              </div>

              <div className={styles.kpiCard}>
                <dt>{t.kpiPosErrLabel}</dt>
                <dd>
                  {fmt(result.maxPosErrM * 1000, 2)} /{' '}
                  {fmt(result.finalPosErrM * 1000, 2)} mm
                  <span className={styles.kpiSub}>
                    {t.kpiPosErrSubPrefix} ({fmt(result.finalPosErrM, 5)} m)
                  </span>
                </dd>
              </div>

              <div className={styles.kpiCard}>
                <dt>{t.kpiNullResLabel}</dt>
                <dd>
                  {config.mode === 'rigid_independent'
                    ? '—'
                    : fmtSci(result.maxNullspaceRes)}
                  <span className={styles.kpiSub}>
                    {config.mode === 'rigid_independent'
                      ? t.kpiRigidNoNull
                      : t.kpiExactZeroNote}
                  </span>
                </dd>
              </div>
            </dl>

            {/* Two side-by-side physics SVGs */}
            <div className={styles.planesGrid}>
              {/* SVG #1: Front x-z grasp view */}
              <div className={styles.chartBlock}>
                <div className={styles.chartHeader}>
                  <h4 className={styles.panelTitle}>{t.frontViewHeading}</h4>
                  <span className={styles.tagPill}>{t.frontViewBadge}</span>
                </div>
                <div className={styles.svgFrame}>
                  <svg
                    className={styles.plotSvg}
                    viewBox={`0 0 ${FRONT_W} ${FRONT_H}`}
                    role="img"
                    aria-label={t.frontViewAriaLabel}>
                    {/* Grid */}
                    {frontGridXs.map(gx => {
                      const px = fx(gx);
                      if (px < FRONT_PAD_L - 2 || px > FRONT_W - FRONT_PAD_R + 2)
                        return null;
                      return (
                        <g key={`fgx-${gx}`}>
                          <line
                            x1={px}
                            y1={FRONT_PAD_T}
                            x2={px}
                            y2={FRONT_H - FRONT_PAD_B}
                            className={styles.gridLine}
                          />
                          <text
                            x={px}
                            y={FRONT_H - 19}
                            textAnchor="middle"
                            className={styles.axisLabel}>
                            {gx.toFixed(1)}
                          </text>
                        </g>
                      );
                    })}
                    {frontGridZs.map(gz => {
                      const py = fz(gz);
                      if (py < FRONT_PAD_T - 2 || py > FRONT_H - FRONT_PAD_B + 2)
                        return null;
                      return (
                        <g key={`fgz-${gz}`}>
                          <line
                            x1={FRONT_PAD_L}
                            y1={py}
                            x2={FRONT_W - FRONT_PAD_R}
                            y2={py}
                            className={
                              Math.abs(gz) < 1e-6
                                ? styles.groundLine
                                : styles.gridLine
                            }
                          />
                          <text
                            x={FRONT_PAD_L - 6}
                            y={py + 3}
                            textAnchor="end"
                            className={styles.axisLabel}>
                            {gz.toFixed(1)}
                          </text>
                        </g>
                      );
                    })}

                    {/* Min-jerk planned trajectory */}
                    {desTrailPts && (
                      <polyline points={desTrailPts} className={styles.trajPath} />
                    )}

                    {/* Desired ghost box */}
                    {snap && (
                      <g>
                        <rect
                          x={fx(snap.desW[0] - HALF_BOX)}
                          y={fz(snap.desW[2] + HALF_BOX)}
                          width={0.4 * frontView.meterScale}
                          height={0.4 * frontView.meterScale}
                          className={styles.desiredBox}
                        />
                        <circle
                          cx={fx(snap.desW[0])}
                          cy={fz(snap.desW[2])}
                          r="3.2"
                          className={styles.desDot}
                        />
                        <text
                          x={fx(snap.desW[0])}
                          y={fz(snap.desW[2] + HALF_BOX) - 5}
                          textAnchor="middle"
                          className={styles.svgTextMuted}>
                          {t.svgTagDesired}
                        </text>
                      </g>
                    )}

                    {/* Actual rigid box + dual jaws + forces */}
                    {snap && frontGeom && (
                      <g>
                        <polygon
                          points={frontGeom.boxPts}
                          className={
                            snap.separated
                              ? styles.actualBoxDanger
                              : snap.slipViolatedLeft || snap.slipViolatedRight
                                ? styles.actualBoxSlip
                                : styles.actualBox
                          }
                        />
                        {/* Box orientation crosshair */}
                        <line
                          x1={fx(snap.posW[0]) - frontGeom.uXX * 12}
                          y1={fz(snap.posW[2]) - frontGeom.uXZ * 12}
                          x2={fx(snap.posW[0]) + frontGeom.uXX * 12}
                          y2={fz(snap.posW[2]) + frontGeom.uXZ * 12}
                          className={styles.boxCross}
                        />
                        <line
                          x1={fx(snap.posW[0]) - frontGeom.uZX * 12}
                          y1={fz(snap.posW[2]) - frontGeom.uZZ * 12}
                          x2={fx(snap.posW[0]) + frontGeom.uZX * 12}
                          y2={fz(snap.posW[2]) + frontGeom.uZZ * 12}
                          className={styles.boxCross}
                        />
                        <circle
                          cx={fx(snap.posW[0])}
                          cy={fz(snap.posW[2])}
                          r="4"
                          className={styles.comDot}
                        />

                        {/* Left jaw pad */}
                        <g
                          transform={`translate(${frontGeom.jawLX.toFixed(1)}, ${frontGeom.jawLY.toFixed(1)}) rotate(${frontGeom.boxAngleDeg.toFixed(2)})`}>
                          <rect
                            x="-4.5"
                            y={-frontGeom.padHeightPx / 2}
                            width="9"
                            height={frontGeom.padHeightPx}
                            rx="2"
                            className={
                              snap.separatedLeft || snap.slipViolatedLeft
                                ? styles.jawPadWarn
                                : styles.jawPadLeft
                            }
                          />
                          {snap.clamped && (
                            <path
                              d={`M -9 ${-frontGeom.padHeightPx / 2 - 4} Q -17 0 -9 ${frontGeom.padHeightPx / 2 + 4}`}
                              className={styles.clampShield}
                            />
                          )}
                        </g>

                        {/* Right jaw pad */}
                        <g
                          transform={`translate(${frontGeom.jawRX.toFixed(1)}, ${frontGeom.jawRY.toFixed(1)}) rotate(${frontGeom.boxAngleDeg.toFixed(2)})`}>
                          <rect
                            x="-4.5"
                            y={-frontGeom.padHeightPx / 2}
                            width="9"
                            height={frontGeom.padHeightPx}
                            rx="2"
                            className={
                              snap.separatedRight || snap.slipViolatedRight
                                ? styles.jawPadWarn
                                : styles.jawPadRight
                            }
                          />
                          {snap.clamped && (
                            <path
                              d={`M 9 ${-frontGeom.padHeightPx / 2 - 4} Q 17 0 9 ${frontGeom.padHeightPx / 2 + 4}`}
                              className={styles.clampShield}
                            />
                          )}
                        </g>

                        {/* Separation gap markers */}
                        {snap.separatedLeft && (
                          <line
                            x1={frontGeom.lBaseX}
                            y1={frontGeom.lBaseY}
                            x2={frontGeom.jawLX + frontGeom.uXX * 4}
                            y2={frontGeom.jawLY + frontGeom.uXZ * 4}
                            className={styles.sepGapLine}
                          />
                        )}
                        {snap.separatedRight && (
                          <line
                            x1={frontGeom.rBaseX}
                            y1={frontGeom.rBaseY}
                            x2={frontGeom.jawRX - frontGeom.uXX * 4}
                            y2={frontGeom.jawRY - frontGeom.uXZ * 4}
                            className={styles.sepGapLine}
                          />
                        )}

                        {/* Normal force arrows */}
                        {(() => {
                          const lenL = scaledForceLen(snap.fnLeftN);
                          const lenR = scaledForceLen(snap.fnRightN);
                          const lOutX = -frontGeom.uXX;
                          const lOutY = -frontGeom.uXZ;
                          const rOutX = frontGeom.uXX;
                          const rOutY = frontGeom.uXZ;

                          const lTipX = snap.separatedLeft
                            ? frontGeom.jawLX + lOutX * (lenL + 8)
                            : frontGeom.jawLX;
                          const lTipY = snap.separatedLeft
                            ? frontGeom.jawLY + lOutY * (lenL + 8)
                            : frontGeom.jawLY;
                          const lTailX = snap.separatedLeft
                            ? frontGeom.jawLX + lOutX * 6
                            : frontGeom.jawLX + lOutX * (lenL + 10);
                          const lTailY = snap.separatedLeft
                            ? frontGeom.jawLY + lOutY * 6
                            : frontGeom.jawLY + lOutY * (lenL + 10);
                          const lDirX = snap.separatedLeft ? lOutX : -lOutX;
                          const lDirY = snap.separatedLeft ? lOutY : -lOutY;

                          const rTipX = snap.separatedRight
                            ? frontGeom.jawRX + rOutX * (lenR + 8)
                            : frontGeom.jawRX;
                          const rTipY = snap.separatedRight
                            ? frontGeom.jawRY + rOutY * (lenR + 8)
                            : frontGeom.jawRY;
                          const rTailX = snap.separatedRight
                            ? frontGeom.jawRX + rOutX * 6
                            : frontGeom.jawRX + rOutX * (lenR + 10);
                          const rTailY = snap.separatedRight
                            ? frontGeom.jawRY + rOutY * 6
                            : frontGeom.jawRY + rOutY * (lenR + 10);
                          const rDirX = snap.separatedRight ? rOutX : -rOutX;
                          const rDirY = snap.separatedRight ? rOutY : -rOutY;

                          const lDanger =
                            snap.separatedLeft ||
                            snap.fnLeftN > config.fIntMaxN + 1e-6;
                          const rDanger =
                            snap.separatedRight ||
                            snap.fnRightN > config.fIntMaxN + 1e-6;

                          return (
                            <>
                              {lenL > 0 && (
                                <g>
                                  <line
                                    x1={lTailX}
                                    y1={lTailY}
                                    x2={lTipX - lDirX * 5}
                                    y2={lTipY - lDirY * 5}
                                    className={
                                      snap.separatedLeft
                                        ? styles.forceDangerDash
                                        : lDanger
                                          ? styles.forceDanger
                                          : styles.forceNormalLeft
                                    }
                                  />
                                  <polygon
                                    points={arrowHeadPoints(
                                      lTipX,
                                      lTipY,
                                      lDirX,
                                      lDirY,
                                    )}
                                    className={
                                      lDanger
                                        ? styles.forceDangerHead
                                        : styles.forceNormalLeftHead
                                    }
                                  />
                                </g>
                              )}
                              {lenR > 0 && (
                                <g>
                                  <line
                                    x1={rTailX}
                                    y1={rTailY}
                                    x2={rTipX - rDirX * 5}
                                    y2={rTipY - rDirY * 5}
                                    className={
                                      snap.separatedRight
                                        ? styles.forceDangerDash
                                        : rDanger
                                          ? styles.forceDanger
                                          : styles.forceNormalRight
                                    }
                                  />
                                  <polygon
                                    points={arrowHeadPoints(
                                      rTipX,
                                      rTipY,
                                      rDirX,
                                      rDirY,
                                    )}
                                    className={
                                      rDanger
                                        ? styles.forceDangerHead
                                        : styles.forceNormalRightHead
                                    }
                                  />
                                </g>
                              )}
                              <text
                                x={clamp(frontGeom.jawLX - 10, FRONT_PAD_L + 36, FRONT_W - 80)}
                                y={frontGeom.jawLY - frontGeom.padHeightPx / 2 - 8}
                                textAnchor="end"
                                className={
                                  lDanger ? styles.svgTextDanger : styles.svgTextBlue
                                }>
                                {t.svgTagLeftArm}: {fmt(snap.fnLeftN, 1)}N
                              </text>
                              <text
                                x={clamp(frontGeom.jawRX + 10, FRONT_PAD_L + 60, FRONT_W - FRONT_PAD_R - 4)}
                                y={frontGeom.jawRY - frontGeom.padHeightPx / 2 - 8}
                                textAnchor="start"
                                className={
                                  rDanger ? styles.svgTextDanger : styles.svgTextGreen
                                }>
                                {t.svgTagRightArm}: {fmt(snap.fnRightN, 1)}N
                              </text>
                            </>
                          );
                        })()}

                        {/* Tangential force z-component arrows */}
                        {Math.abs(snap.ftLeftVec[2]) > 0.5 &&
                          (() => {
                            const dirSign = Math.sign(snap.ftLeftVec[2]);
                            const len = clamp(
                              10 + Math.abs(snap.ftLeftVec[2]) * 1.4,
                              10,
                              30,
                            );
                            const ax = frontGeom.jawLX - frontGeom.uXX * 12;
                            const ay = frontGeom.jawLY - frontGeom.uXZ * 12;
                            const tx = ax + frontGeom.uZX * dirSign * len;
                            const ty = ay + frontGeom.uZZ * dirSign * len;
                            return (
                              <g>
                                <line
                                  x1={ax}
                                  y1={ay}
                                  x2={tx - frontGeom.uZX * dirSign * 4}
                                  y2={ty - frontGeom.uZZ * dirSign * 4}
                                  className={styles.forceTangential}
                                />
                                <polygon
                                  points={arrowHeadPoints(
                                    tx,
                                    ty,
                                    frontGeom.uZX * dirSign,
                                    frontGeom.uZZ * dirSign,
                                    6,
                                    3.2,
                                  )}
                                  className={styles.forceTangentialHead}
                                />
                              </g>
                            );
                          })()}
                        {Math.abs(snap.ftRightVec[2]) > 0.5 &&
                          (() => {
                            const dirSign = Math.sign(snap.ftRightVec[2]);
                            const len = clamp(
                              10 + Math.abs(snap.ftRightVec[2]) * 1.4,
                              10,
                              30,
                            );
                            const ax = frontGeom.jawRX + frontGeom.uXX * 12;
                            const ay = frontGeom.jawRY + frontGeom.uXZ * 12;
                            const tx = ax + frontGeom.uZX * dirSign * len;
                            const ty = ay + frontGeom.uZZ * dirSign * len;
                            return (
                              <g>
                                <line
                                  x1={ax}
                                  y1={ay}
                                  x2={tx - frontGeom.uZX * dirSign * 4}
                                  y2={ty - frontGeom.uZZ * dirSign * 4}
                                  className={styles.forceTangential}
                                />
                                <polygon
                                  points={arrowHeadPoints(
                                    tx,
                                    ty,
                                    frontGeom.uZX * dirSign,
                                    frontGeom.uZZ * dirSign,
                                    6,
                                    3.2,
                                  )}
                                  className={styles.forceTangentialHead}
                                />
                              </g>
                            );
                          })()}

                        {/* External force pulse vector */}
                        {frontGeom.hasExtForce && (() => {
                          const cx = fx(snap.posW[0]);
                          const cy = fz(snap.posW[2]);
                          if (frontGeom.extMagXZ > 0.2) {
                            const dx = frontGeom.extFx / frontGeom.extMagXZ;
                            const dy = -frontGeom.extFz / frontGeom.extMagXZ;
                            const len = clamp(16 + frontGeom.extMagXZ * 1.8, 18, 42);
                            const tipX = cx + dx * len;
                            const tipY = cy + dy * len;
                            return (
                              <g>
                                <line
                                  x1={cx}
                                  y1={cy}
                                  x2={tipX - dx * 5}
                                  y2={tipY - dy * 5}
                                  className={styles.extForceArrow}
                                />
                                <polygon
                                  points={arrowHeadPoints(tipX, tipY, dx, dy, 8, 4)}
                                  className={styles.forceDangerHead}
                                />
                                <text
                                  x={tipX + (dx >= 0 ? 6 : -6)}
                                  y={tipY + (dy >= 0 ? 12 : -4)}
                                  textAnchor={dx >= 0 ? 'start' : 'end'}
                                  className={styles.svgTextDanger}>
                                  F_ext ({fmt(frontGeom.extFx, 0)},
                                  {fmt(frontGeom.extFy, 0)},
                                  {fmt(frontGeom.extFz, 0)})N
                                </text>
                              </g>
                            );
                          }
                          return (
                            <text
                              x={cx}
                              y={cy - 18}
                              textAnchor="middle"
                              className={styles.svgTextDanger}>
                              Fy={fmt(frontGeom.extFy, 0)}N
                            </text>
                          );
                        })()}

                        {/* External torque My arc */}
                        {frontGeom.hasExtTorqueY && (() => {
                          const cx = fx(snap.posW[0]);
                          const cy = fz(snap.posW[2]);
                          const r = 20;
                          const ccw = snap.mExtO[1] < 0;
                          const d = ccw
                            ? `M ${cx - r} ${cy} A ${r} ${r} 0 0 0 ${cx + r} ${cy}`
                            : `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`;
                          const tipX = cx + r;
                          const tipY = cy;
                          return (
                            <g>
                              <path d={d} className={styles.extTorqueArc} />
                              <polygon
                                points={arrowHeadPoints(
                                  tipX,
                                  tipY,
                                  0,
                                  ccw ? -1 : 1,
                                  6,
                                  3.2,
                                )}
                                className={styles.forceDangerHead}
                              />
                              <text
                                x={cx}
                                y={cy + (ccw ? r + 12 : -r - 5)}
                                textAnchor="middle"
                                className={styles.svgTextDanger}>
                                My={fmt(snap.mExtO[1], 1)}N·m
                              </text>
                            </g>
                          );
                        })()}

                        {/* Slave bias indicator */}
                        {frontGeom.hasBias && (() => {
                          const biasRightEdgeLimit = FRONT_W - FRONT_PAD_R - 4;
                          const biasFlipLeft =
                            frontGeom.jawRX + 10 + 76 > biasRightEdgeLimit;
                          const biasX = biasFlipLeft
                            ? clamp(
                                frontGeom.jawRX + 4,
                                FRONT_PAD_L + 76,
                                biasRightEdgeLimit,
                              )
                            : Math.max(FRONT_PAD_L + 4, frontGeom.jawRX + 10);
                          return (
                            <text
                              x={biasX}
                              y={frontGeom.jawRY + frontGeom.padHeightPx / 2 + 12}
                              textAnchor={biasFlipLeft ? 'end' : 'start'}
                              className={styles.svgTextAmber}>
                              {t.svgTagBias}{' '}
                              {fmt(
                                Math.hypot(
                                  snap.biasRO[0],
                                  snap.biasRO[1],
                                  snap.biasRO[2],
                                ) * 1000,
                                1,
                              )}{' '}
                              mm
                            </text>
                          );
                        })()}

                        {/* Clamp shield label */}
                        {snap.clamped && (
                          <text
                            x={fx(snap.posW[0])}
                            y={fz(snap.posW[2] - HALF_BOX) + 16}
                            textAnchor="middle"
                            className={styles.svgTextAmber}>
                            {t.svgTagClampShield} α={fmt(snap.clampAlpha, 2)}
                          </text>
                        )}

                        {/* Separation tag */}
                        {snap.separated && (
                          <text
                            x={fx(snap.posW[0])}
                            y={fz(snap.posW[2] - HALF_BOX) + (snap.clamped ? 29 : 16)}
                            textAnchor="middle"
                            className={styles.svgTextDanger}>
                            {t.svgTagSepGap}
                          </text>
                        )}
                      </g>
                    )}

                    {/* Scale bar & axes */}
                    <line
                      x1={FRONT_PAD_L + 8}
                      y1={FRONT_H - 7}
                      x2={FRONT_PAD_L + 8 + scaleBarPx}
                      y2={FRONT_H - 7}
                      className={styles.scaleBar}
                    />
                    <text
                      x={FRONT_PAD_L + 12 + scaleBarPx}
                      y={FRONT_H - 4}
                      className={styles.svgTextMuted}>
                      {scaleBarM} m
                    </text>
                    <text
                      x={FRONT_W - FRONT_PAD_R}
                      y={FRONT_H - 4}
                      textAnchor="end"
                      className={styles.svgText}>
                      +x (m)
                    </text>
                    <text
                      x={FRONT_PAD_L - 6}
                      y={FRONT_PAD_T - 6}
                      textAnchor="end"
                      className={styles.svgText}>
                      +z (m)
                    </text>
                  </svg>
                </div>

                <div className={styles.legendRow}>
                  <span>
                    <i className={`${styles.swatch} ${styles.swatchDesired}`} />
                    {t.legendDesired}
                  </span>
                  <span>
                    <i className={`${styles.swatch} ${styles.swatchFnLeft}`} />
                    {t.legendFnLeft}
                  </span>
                  <span>
                    <i className={`${styles.swatch} ${styles.swatchFnRight}`} />
                    {t.legendFnRight}
                  </span>
                  <span>
                    <i className={`${styles.swatch} ${styles.swatchFt}`} />
                    {t.legendFt}
                  </span>
                  <span>
                    <i className={`${styles.swatch} ${styles.swatchExt}`} />
                    {t.legendExtForce}
                  </span>
                  <span>
                    <i className={`${styles.swatch} ${styles.swatchClamp}`} />
                    {t.legendClampShield}
                  </span>
                </div>
              </div>

              {/* SVG #2: Dual-arm Coulomb friction cone */}
              <div className={styles.chartBlock}>
                <div className={styles.chartHeader}>
                  <h4 className={styles.panelTitle}>{t.coneHeading}</h4>
                  <span className={styles.tagPill}>
                    μ_s={fmt(config.muStatic, 2)} · μ_k={fmt(muK, 3)}
                  </span>
                </div>
                <div className={styles.svgFrame}>
                  <svg
                    className={styles.plotSvg}
                    viewBox={`0 0 ${CONE_W} ${CONE_H}`}
                    role="img"
                    aria-label={t.coneAriaLabel}>
                    {/* Separation zone f_n <= 0 */}
                    {cxCone(0) > CONE_PAD_L && (
                      <rect
                        x={CONE_PAD_L}
                        y={CONE_PAD_T}
                        width={Math.max(0, cxCone(0) - CONE_PAD_L)}
                        height={conePlotH}
                        className={styles.sepZoneFill}
                      />
                    )}

                    {/* Stick cone shaded polygon */}
                    <polygon points={stickPolyPts} className={styles.stickConeFill} />

                    {/* Grid */}
                    {coneXTicks.map(v => (
                      <g key={`cx-${v}`}>
                        <line
                          x1={cxCone(v)}
                          y1={CONE_PAD_T}
                          x2={cxCone(v)}
                          y2={CONE_PAD_T + conePlotH}
                          className={
                            v === 0 ? styles.zeroWall : styles.gridLine
                          }
                        />
                        <text
                          x={cxCone(v)}
                          y={CONE_H - 22}
                          textAnchor="middle"
                          className={styles.axisLabel}>
                          {v}
                        </text>
                      </g>
                    ))}
                    {coneYTicks.map(v => (
                      <g key={`cy-${v}`}>
                        <line
                          x1={CONE_PAD_L}
                          y1={cyCone(v)}
                          x2={CONE_W - CONE_PAD_R}
                          y2={cyCone(v)}
                          className={styles.gridLine}
                        />
                        <text
                          x={CONE_PAD_L - 6}
                          y={cyCone(v) + 3}
                          textAnchor="end"
                          className={styles.axisLabel}>
                          {v}
                        </text>
                      </g>
                    ))}

                    {/* Plot frame */}
                    <rect
                      x={CONE_PAD_L}
                      y={CONE_PAD_T}
                      width={conePlotW}
                      height={conePlotH}
                      className={styles.subplotBorder}
                    />

                    {/* Static & kinetic friction boundaries */}
                    <line
                      x1={cxCone(0)}
                      y1={cyCone(0)}
                      x2={cxCone(coneStaticEndFn)}
                      y2={cyCone(config.muStatic * coneStaticEndFn)}
                      className={styles.coneStaticLine}
                    />
                    <line
                      x1={cxCone(0)}
                      y1={cyCone(0)}
                      x2={cxCone(coneKineticEndFn)}
                      y2={cyCone(muK * coneKineticEndFn)}
                      className={styles.coneKineticLine}
                    />

                    {/* Safety normal limit line f_int_max */}
                    {config.fIntMaxN <= coneBounds.xMax && (
                      <>
                        <line
                          x1={cxCone(config.fIntMaxN)}
                          y1={CONE_PAD_T}
                          x2={cxCone(config.fIntMaxN)}
                          y2={CONE_PAD_T + conePlotH}
                          className={styles.limitLine}
                        />
                        <text
                          x={cxCone(config.fIntMaxN) - 4}
                          y={CONE_PAD_T + 12}
                          textAnchor="end"
                          className={styles.svgTextDanger}>
                          {t.svgTagMaxLimit}
                        </text>
                      </>
                    )}

                    {/* Zone labels */}
                    {cxCone(0) - CONE_PAD_L > 42 && (
                      <text
                        x={(CONE_PAD_L + cxCone(0)) * 0.5}
                        y={CONE_PAD_T + 26}
                        textAnchor="middle"
                        className={styles.svgTextDanger}>
                        {t.svgTagSepZone}
                      </text>
                    )}
                    <text
                      x={CONE_PAD_L + 10}
                      y={CONE_PAD_T + 14}
                      className={styles.svgTextAmber}>
                      {t.svgTagSlipZone}
                    </text>
                    <text
                      x={cxCone(Math.min(config.fIntMaxN, coneBounds.xMax) * 0.65)}
                      y={cyCone(0) - 8}
                      textAnchor="middle"
                      className={styles.svgTextGreen}>
                      {t.svgTagStickZone}
                    </text>

                    {/* Operating trajectories */}
                    <polyline points={coneTrailL} className={styles.coneTrailLeft} />
                    <polyline points={coneTrailR} className={styles.coneTrailRight} />

                    {/* Live operating points */}
                    {snap && (
                      <>
                        <circle
                          cx={cxCone(snap.fnLeftN)}
                          cy={cyCone(snap.ftLeftN)}
                          r="5.2"
                          className={
                            snap.separatedLeft || snap.slipViolatedLeft
                              ? styles.coneDotDanger
                              : styles.coneDotLeft
                          }
                        />
                        <polygon
                          points={`${cxCone(snap.fnRightN)},${cyCone(snap.ftRightN) - 5.8} ${cxCone(snap.fnRightN) + 5.8},${cyCone(snap.ftRightN)} ${cxCone(snap.fnRightN)},${cyCone(snap.ftRightN) + 5.8} ${cxCone(snap.fnRightN) - 5.8},${cyCone(snap.ftRightN)}`}
                          className={
                            snap.separatedRight || snap.slipViolatedRight
                              ? styles.coneDotDanger
                              : styles.coneDotRight
                          }
                        />
                        <text
                          x={clamp(
                            cxCone(snap.fnLeftN) + 8,
                            CONE_PAD_L + 6,
                            CONE_W - CONE_PAD_R - 20,
                          )}
                          y={clamp(
                            cyCone(snap.ftLeftN) - 7,
                            CONE_PAD_T + 12,
                            CONE_PAD_T + conePlotH - 4,
                          )}
                          className={styles.svgTextBlue}>
                          {t.svgTagLeftArm}
                        </text>
                        <text
                          x={clamp(
                            cxCone(snap.fnRightN) + 8,
                            CONE_PAD_L + 6,
                            CONE_W - CONE_PAD_R - 20,
                          )}
                          y={clamp(
                            cyCone(snap.ftRightN) + 12,
                            CONE_PAD_T + 12,
                            CONE_PAD_T + conePlotH - 4,
                          )}
                          className={styles.svgTextGreen}>
                          {t.svgTagRightArm}
                        </text>
                      </>
                    )}

                    {/* Axis titles */}
                    <text
                      x={CONE_PAD_L + conePlotW * 0.5}
                      y={CONE_H - 6}
                      textAnchor="middle"
                      className={styles.svgText}>
                      f_n (N)
                    </text>
                    <text
                      x={CONE_PAD_L - 6}
                      y={CONE_PAD_T - 7}
                      textAnchor="end"
                      className={styles.svgText}>
                      ‖f_t‖₂ (N)
                    </text>
                  </svg>
                </div>

                <div className={styles.legendRow}>
                  <span>
                    <i className={`${styles.swatch} ${styles.swatchLineGreen}`} />
                    {t.legendMuStatic}
                  </span>
                  <span>
                    <i
                      className={`${styles.swatch} ${styles.swatchLineAmberDash}`}
                    />
                    {t.legendMuKinetic}
                  </span>
                  <span>
                    <i
                      className={`${styles.swatch} ${styles.swatchLineDangerDash}`}
                    />
                    {t.svgTagMaxLimit}
                  </span>
                  <span>
                    <i className={`${styles.swatch} ${styles.swatchFnLeft}`} />
                    {t.legendFnLeft}
                  </span>
                  <span>
                    <i className={`${styles.swatch} ${styles.swatchFnRight}`} />
                    {t.legendFnRight}
                  </span>
                </div>
              </div>
            </div>

            {/* SVG #3: Synchronized 3-track Diagnostic Time-Series */}
            <div className={styles.chartBlock}>
              <div className={styles.chartHeader}>
                <h4 className={styles.panelTitle}>
                  <Activity size={15} aria-hidden="true" />
                  {t.seriesHeading}
                </h4>
                <span className={styles.tagPill}>{t.seriesBadge}</span>
              </div>
              <div className={styles.svgFrame}>
                <svg
                  className={styles.seriesSvg}
                  viewBox={`0 0 ${SER_W} ${SER_H}`}
                  role="slider"
                  tabIndex={0}
                  aria-label={t.seriesAriaLabel}
                  aria-valuemin={0}
                  aria-valuemax={maxTick}
                  aria-valuenow={safeTick}
                  aria-valuetext={
                    snap ? `${fmt(snap.t, 3)} s` : '0.000 s'
                  }
                  onKeyDown={handleSeriesKeyDown}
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
                  {/* Event shading bands */}
                  {distIntervals.map((iv, i) => (
                    <g key={`dist-${i}`}>
                      <rect
                        x={txSer(iv.t0)}
                        y={FN_Y1}
                        width={Math.max(2, txSer(iv.t1) - txSer(iv.t0))}
                        height={FN_Y2 - FN_Y1}
                        className={styles.bandDist}
                      />
                      <rect
                        x={txSer(iv.t0)}
                        y={UT_Y1}
                        width={Math.max(2, txSer(iv.t1) - txSer(iv.t0))}
                        height={UT_Y2 - UT_Y1}
                        className={styles.bandDist}
                      />
                      <rect
                        x={txSer(iv.t0)}
                        y={CS_Y1}
                        width={Math.max(2, txSer(iv.t1) - txSer(iv.t0))}
                        height={CS_Y2 - CS_Y1}
                        className={styles.bandDist}
                      />
                    </g>
                  ))}
                  {slipIntervals.map((iv, i) => (
                    <g key={`slip-${i}`}>
                      <rect
                        x={txSer(iv.t0)}
                        y={UT_Y1}
                        width={Math.max(2, txSer(iv.t1) - txSer(iv.t0))}
                        height={UT_Y2 - UT_Y1}
                        className={styles.bandSlip}
                      />
                      <rect
                        x={txSer(iv.t0)}
                        y={CS_Y1}
                        width={Math.max(2, txSer(iv.t1) - txSer(iv.t0))}
                        height={CS_Y2 - CS_Y1}
                        className={styles.bandSlip}
                      />
                    </g>
                  ))}
                  {clampIntervals.map((iv, i) => (
                    <rect
                      key={`clp-${i}`}
                      x={txSer(iv.t0)}
                      y={FN_Y1}
                      width={Math.max(2, txSer(iv.t1) - txSer(iv.t0))}
                      height="4"
                      className={styles.bandClampStrip}
                    />
                  ))}

                  {/* Time grid */}
                  {timeTicks.map(sec => (
                    <g key={`tt-${sec}`}>
                      <line
                        x1={txSer(sec)}
                        y1={FN_Y1}
                        x2={txSer(sec)}
                        y2={CS_Y2}
                        className={styles.gridLine}
                      />
                      <text
                        x={txSer(sec)}
                        y={SER_H - 12}
                        textAnchor="middle"
                        className={styles.axisLabel}>
                        {sec}s
                      </text>
                    </g>
                  ))}

                  {/* Subplot frames */}
                  <rect
                    x={SER_PAD_L}
                    y={FN_Y1}
                    width={SER_PLOT_W}
                    height={FN_Y2 - FN_Y1}
                    className={styles.subplotBorder}
                  />
                  <rect
                    x={SER_PAD_L}
                    y={UT_Y1}
                    width={SER_PLOT_W}
                    height={UT_Y2 - UT_Y1}
                    className={styles.subplotBorder}
                  />
                  <rect
                    x={SER_PAD_L}
                    y={CS_Y1}
                    width={SER_PLOT_W}
                    height={CS_Y2 - CS_Y1}
                    className={styles.subplotBorder}
                  />

                  {/* Subplot 1: Normal forces */}
                  <text x={SER_PAD_L} y={16} className={styles.svgText}>
                    {t.seriesSubNormal}
                  </text>
                  {distIntervals.length > 0 && (
                    <text
                      x={(txSer(distIntervals[0].t0) + txSer(distIntervals[0].t1)) * 0.5}
                      y={FN_Y1 + 14}
                      textAnchor="middle"
                      className={styles.svgTextBlue}>
                      {t.svgTagDistBand}
                    </text>
                  )}
                  <text
                    x={SER_PAD_L - 6}
                    y={FN_Y1 + 8}
                    textAnchor="end"
                    className={styles.axisLabel}>
                    {fmt(fnMax, 0)}
                  </text>
                  <text
                    x={SER_PAD_L - 6}
                    y={FN_Y2}
                    textAnchor="end"
                    className={styles.axisLabel}>
                    {fmt(fnMin, 0)}
                  </text>
                  {fnMin < -1 && (
                    <line
                      x1={SER_PAD_L}
                      y1={yFn(0)}
                      x2={SER_PAD_L + SER_PLOT_W}
                      y2={yFn(0)}
                      className={styles.zeroWall}
                    />
                  )}
                  <line
                    x1={SER_PAD_L}
                    y1={yFn(config.fIntMaxN)}
                    x2={SER_PAD_L + SER_PLOT_W}
                    y2={yFn(config.fIntMaxN)}
                    className={styles.limitLine}
                  />
                  <text
                    x={SER_PAD_L + SER_PLOT_W + 6}
                    y={yFn(config.fIntMaxN) + 3}
                    textAnchor="start"
                    className={styles.svgTextDanger}>
                    {fmt(config.fIntMaxN, 0)}N
                  </text>
                  <polyline points={fnLPts} className={styles.curveFnLeft} />
                  <polyline points={fnRPts} className={styles.curveFnRight} />
                  <polyline points={gripPts} className={styles.curveGripState} />

                  {/* Subplot 2: Friction utilization */}
                  <text x={SER_PAD_L} y={UT_Y1 - 7} className={styles.svgText}>
                    {t.seriesSubUtil}
                    {utilWasCapped ? ` (≤ ${fmt(utilCap, 1)})` : ''}
                  </text>
                  <text
                    x={SER_PAD_L - 6}
                    y={UT_Y1 + 8}
                    textAnchor="end"
                    className={styles.axisLabel}>
                    {fmt(utilCap, 1)}
                  </text>
                  <text
                    x={SER_PAD_L - 6}
                    y={UT_Y2}
                    textAnchor="end"
                    className={styles.axisLabel}>
                    0
                  </text>
                  <line
                    x1={SER_PAD_L}
                    y1={yUtil(1.0)}
                    x2={SER_PAD_L + SER_PLOT_W}
                    y2={yUtil(1.0)}
                    className={styles.limitLine}
                  />
                  <text
                    x={SER_PAD_L + SER_PLOT_W + 6}
                    y={yUtil(1.0) + 3}
                    textAnchor="start"
                    className={styles.svgTextDanger}>
                    {t.svgTagUtilLimit}
                  </text>
                  {utilWasCapped && (
                    <text
                      x={SER_PAD_L + SER_PLOT_W - 4}
                      y={UT_Y1 + 12}
                      textAnchor="end"
                      className={styles.svgTextDanger}>
                      {t.svgTagUtilCap}: {fmt(result.maxFrictionUtil, 2)}
                    </text>
                  )}
                  <polyline points={utilPts} className={styles.curveUtil} />

                  {/* Subplot 3: clamp_alpha & slip_disp_m */}
                  <text x={SER_PAD_L} y={CS_Y1 - 7} className={styles.svgText}>
                    {t.seriesSubClampSlip}
                  </text>
                  <text
                    x={SER_PAD_L - 6}
                    y={CS_Y1 + 8}
                    textAnchor="end"
                    className={styles.axisLabel}>
                    1.0
                  </text>
                  <text
                    x={SER_PAD_L - 6}
                    y={CS_Y2}
                    textAnchor="end"
                    className={styles.axisLabel}>
                    0.0
                  </text>
                  <text
                    x={SER_PAD_L + SER_PLOT_W + 6}
                    y={CS_Y1 + 8}
                    textAnchor="start"
                    className={styles.axisLabel}>
                    {slipDisplayMaxMm}mm
                  </text>
                  <text
                    x={SER_PAD_L + SER_PLOT_W + 6}
                    y={CS_Y2}
                    textAnchor="start"
                    className={styles.axisLabel}>
                    0mm
                  </text>
                  <line
                    x1={SER_PAD_L}
                    y1={ySlip(30)}
                    x2={SER_PAD_L + SER_PLOT_W}
                    y2={ySlip(30)}
                    className={styles.limitLine}
                  />
                  <text
                    x={SER_PAD_L + SER_PLOT_W - 4}
                    y={ySlip(30) - 3}
                    textAnchor="end"
                    className={styles.svgTextDanger}>
                    {t.svgTagSlipLimit}
                  </text>
                  <polyline points={alphaPts} className={styles.curveAlpha} />
                  <polyline points={slipPts} className={styles.curveSlip} />

                  {/* Cursor vertical line & dots */}
                  {snap && (
                    <g>
                      <line
                        x1={txSer(snap.t)}
                        y1={FN_Y1}
                        x2={txSer(snap.t)}
                        y2={CS_Y2}
                        className={styles.cursorLine}
                      />
                      <circle
                        cx={txSer(snap.t)}
                        cy={yFn(snap.fnLeftN)}
                        r="3.2"
                        className={styles.coneDotLeft}
                      />
                      <circle
                        cx={txSer(snap.t)}
                        cy={yFn(snap.fnRightN)}
                        r="3.0"
                        className={styles.coneDotRight}
                      />
                      <circle
                        cx={txSer(snap.t)}
                        cy={yUtil(snap.utilMax)}
                        r="3.2"
                        className={styles.cursorDot}
                      />
                      <circle
                        cx={txSer(snap.t)}
                        cy={yAlpha(snap.clampAlpha)}
                        r="3.0"
                        className={styles.coneDotLeft}
                      />
                      <circle
                        cx={txSer(snap.t)}
                        cy={ySlip(snap.slipDispM * 1000)}
                        r="3.0"
                        className={styles.cursorDot}
                      />
                    </g>
                  )}
                </svg>
              </div>

              <div className={styles.legendRow}>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchFnLeft}`} />
                  {t.legendFnLeft}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchFnRight}`} />
                  {t.legendFnRight}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchLineAmberDash}`} />
                  {t.legendGripState}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchExt}`} />
                  {t.legendUtilMax}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchFnLeft}`} />
                  {t.legendClampAlpha}
                </span>
                <span>
                  <i
                    className={`${styles.swatch} ${styles.swatchLineDangerDash}`}
                  />
                  {t.legendSlipDisp}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchBandDist}`} />
                  {t.legendBandDist}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchBandSlip}`} />
                  {t.legendBandSlip}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchClamp}`} />
                  {t.legendBandClamp}
                </span>
              </div>
            </div>

            {/* Scrubber & Snapshot */}
            <div className={styles.scrubberRow}>
              <div className={styles.sliderHead}>
                <label htmlFor={`${baseId}-cursor`}>{t.cursorLabel}</label>
                <span className={styles.sliderValue}>
                  {snap
                    ? `${fmt(snap.t, 3)} s / ${fmt(maxTimeS, 2)} s`
                    : '0.000 s'}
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
                      {fmt(snap.t, 3)} s · #{snap.tick}
                    </dd>
                  </div>
                  <div>
                    <dt>{t.snapNormal}</dt>
                    <dd
                      className={
                        snap.separated ||
                        Math.max(snap.fnLeftN, snap.fnRightN) >
                          config.fIntMaxN + 1e-6
                          ? styles.valDanger
                          : undefined
                      }>
                      {fmt(snap.fnLeftN, 2)} / {fmt(snap.fnRightN, 2)} N
                    </dd>
                  </div>
                  <div>
                    <dt>{t.snapTangential}</dt>
                    <dd>
                      {fmt(snap.ftLeftN, 2)} / {fmt(snap.ftRightN, 2)} N
                    </dd>
                  </div>
                  <div>
                    <dt>{t.snapUtil}</dt>
                    <dd
                      className={
                        snap.utilMax > 1.0
                          ? styles.valDanger
                          : snap.utilMax > 0.85
                            ? styles.valWarn
                            : undefined
                      }>
                      {fmt(snap.utilMax, 3)}
                    </dd>
                  </div>
                  <div>
                    <dt>{t.snapClampGrip}</dt>
                    <dd>
                      α={fmt(snap.clampAlpha, 3)} · {fmt(snap.fGripStateN, 1)} N
                    </dd>
                  </div>
                  <div>
                    <dt>{t.snapSlipErr}</dt>
                    <dd>
                      {fmt(snap.slipDispM * 1000, 2)} /{' '}
                      {fmt(snap.posErrM * 1000, 2)} mm
                    </dd>
                  </div>
                </dl>
              )}
              {(hasBiasNow || hasDistNow) && (
                <p className={styles.fieldHint}>
                  offset_o = ({fmt(config.biasXMm, 1)}, {fmt(config.biasYMm, 1)},{' '}
                  {fmt(config.biasZMm, 1)}) mm · F_ext = (
                  {fmt(config.distForceXN, 0)}, {fmt(config.distForceYN, 0)},{' '}
                  {fmt(config.distForceZN, 0)}) N · M_ext = (
                  {fmt(config.distTorqueXNm, 1)}, {fmt(config.distTorqueYNm, 1)},{' '}
                  {fmt(config.distTorqueZNm, 1)}) N·m
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Collapsible Duality & m/mm Scaling Invariance Panel */}
        <section className={styles.dualityCard}>
          <button
            type="button"
            className={styles.dualityToggle}
            aria-expanded={dualityOpen}
            aria-controls={dualityOpen ? dualityPanelId : undefined}
            onClick={() => setDualityOpen(prev => !prev)}>
            <span className={styles.dualityToggleTitle}>
              <Scale size={15} aria-hidden="true" />
              {t.dualityToggleTitle}
            </span>
            <span className={styles.dualityToggleMeta}>
              {dualityOpen ? t.dualityToggleHide : t.dualityToggleShow}
              {dualityOpen ? (
                <ChevronUp size={16} aria-hidden="true" />
              ) : (
                <ChevronDown size={16} aria-hidden="true" />
              )}
            </span>
          </button>

          {dualityOpen && (
            <div className={styles.dualityBody} id={dualityPanelId}>
              <p className={styles.dualityIntro}>{t.dualityIntro}</p>
              <div className={styles.tableScroll}>
                <table className={styles.dualityTable}>
                  <thead>
                    <tr>
                      <th scope="col">{t.dualityColWeighting}</th>
                      <th scope="col">{t.dualityColRightInv}</th>
                      <th scope="col">{t.dualityColNullRes}</th>
                      <th scope="col">{t.dualityColWOrtho}</th>
                      <th scope="col">{t.dualityColPower}</th>
                      <th scope="col">{t.dualityColMotDiff}</th>
                      <th scope="col">{t.dualityColIntDiff}</th>
                      <th scope="col">{t.dualityColInvariant}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {duality.rows.map(row => (
                      <tr key={row.weighting}>
                        <td>{row.weighting}</td>
                        <td>{fmtSci(row.rightInvFrobErr)}</td>
                        <td>{fmtSci(row.nullspaceResNorm)}</td>
                        <td>{fmtSci(row.wOrthogonalityErr)}</td>
                        <td>{fmtSci(row.powerConservationErr)}</td>
                        <td>{fmtSci(row.mVsMmMotionMaxDiff)}</td>
                        <td>{fmtSci(row.mVsMmInternalMaxDiff)}</td>
                        <td
                          className={
                            row.unitInvariant
                              ? styles.dualityStatusOk
                              : styles.dualityStatusBad
                          }>
                          {row.unitInvariant ? t.dualityYes : t.dualityNo}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className={styles.dualityFooter}>
                <div className={styles.dualityChip}>
                  {t.dualityIdemLabel}:{' '}
                  <code>{fmtSci(duality.projectorIdempotenceErr)}</code>
                </div>
                <div className={styles.dualityChip}>
                  {t.dualityMzLabel}: {t.dualityMzForceTag}{' '}
                  <code>{fmt(duality.pureMzForceShare, 4)} N·m</code> /{' '}
                  {t.dualityMzWristTag}{' '}
                  <code>{fmt(duality.pureMzWristShare, 4)} N·m</code>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </figure>
  );
}
