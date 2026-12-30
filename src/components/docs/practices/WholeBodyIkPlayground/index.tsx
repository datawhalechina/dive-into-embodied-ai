import React, {useEffect, useId, useMemo, useRef, useState} from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  Compass,
  Gauge,
  Move3d,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Sliders,
} from 'lucide-react';
import {wholeBodyIkPlaygroundText} from './messages';
import {
  DEFAULT_MODEL,
  EXPERIMENT_NAMES,
  armWorldJacobian,
  buildSecondaryVelocity,
  clamp,
  closedFormNullspaceLeakage,
  createPresetParams,
  forwardKinematics,
  jointLimitCenteringGradient,
  jointLimitMargins,
  linkPositions,
  maxArmReachM,
  paramsToSimConfig,
  poseErrorNorms,
  qAMid,
  runAllReferencePresets,
  simulateIkRolloutSafe,
  taskPoseError,
  translationalManipulabilityEllipse,
  vecNorm,
  wholeBodyIkStepVelocity,
  wholeBodyJacobian,
  wrapAngle,
  type ExperimentName,
  type NullspaceVariant,
  type PlaygroundParams,
  type RolloutResult,
  type SingularityVariant,
  type VariantName,
  type Vec3,
} from './simulation';
import styles from './styles.module.css';

// SVG #1: 2D Top-Down Workspace geometry
const WS_W = 680;
const WS_H = 388;
const WS_PAD_L = 44;
const WS_PAD_R = 22;
const WS_PAD_T = 22;
const WS_PAD_B = 34;

// SVG #2: Joint Limits & Velocity Saturation panel geometry
const G_W = 680;
const G_H = 226;
const G_LABEL_X = 14;
const G_TRACK_X = 186;
const G_TRACK_W = 326;
const G_VAL_X = 666;

// SVG #3: Dual-Axis Time-Series geometry
const C_W = 680;
const C_H = 242;
const C_PAD_L = 56;
const C_PAD_R = 58;
const C_PAD_T = 24;
const C_PAD_B = 34;

const ELLIPSE_VISUAL_SCALE_M = 0.16;
const QUICK_LAMBDAS: readonly number[] = [0, 1e-4, 0.1, 0.15] as const;

type RightAxisMetric = 'sigma' | 'manip';

/** Pure numeric formatter: NEVER appends units so trilingual templates never duplicate symbols. */
function fmtNum(v: number | null | undefined, digits = 3): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(digits);
}

function fmtSigned(v: number, digits = 2): string {
  if (!Number.isFinite(v)) return '—';
  return `${v >= 0 ? '+' : ''}${v.toFixed(digits)}`;
}

function fmtSci(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '∞';
  if (v === 0) return '0.00e+0';
  if (Math.abs(v) >= 1e-3 && Math.abs(v) < 1e4) return v.toFixed(Math.min(6, digits + 2));
  return v.toExponential(digits);
}

function fmtLambdaChip(lam: number): string {
  if (lam === 0) return '0';
  if (lam === 1e-4) return '1e-4';
  return lam.toFixed(2);
}

function fillTpl(tpl: string, vars: Record<string, string | number>): string {
  let out = tpl;
  for (const [key, val] of Object.entries(vars)) {
    out = out.split(`{${key}}`).join(String(val));
  }
  return out;
}

/** Estimates SVG pill badge width for 9px monospace labels across CJK (10.2px) and Latin (6.0px). */
function estimateSvgPillWidth(label: string): number {
  let w = 0;
  for (const ch of label) {
    const code = ch.charCodeAt(0);
    w += code > 0x2e7f ? 10.2 : 6.0;
  }
  return Math.max(46, Math.ceil(w + 18));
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

interface WorldBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

function baseBoundsForExperiment(experiment: ExperimentName): WorldBounds {
  switch (experiment) {
    case 'fixed_base_fail':
    case 'coordinated_reach':
      return {minX: -1.05, maxX: 2.55, minY: -1.25, maxY: 1.45};
    case 'joint_limit_nullspace':
      return {minX: -1.25, maxX: 1.55, minY: -1.2, maxY: 1.35};
    case 'singularity_damping':
      return {minX: -0.65, maxX: 1.85, minY: -0.95, maxY: 1.15};
  }
}

function defaultStepForPreset(experiment: ExperimentName, rollout: RolloutResult): number {
  const last = Math.max(0, rollout.trace.length - 1);
  if (experiment === 'coordinated_reach' && rollout.convergeStep !== null) {
    return clamp(rollout.convergeStep, 0, last);
  }
  if (experiment === 'singularity_damping') {
    return Math.min(18, last);
  }
  return last;
}

function jointHealthClass(margin: number): string {
  if (margin < 0.1) return styles.jointDanger;
  if (margin < 0.2) return styles.jointWarn;
  return styles.jointSafe;
}

function barFillClass(margin: number): string {
  if (margin < 0.1) return styles.gaugeFillDanger;
  if (margin < 0.2) return styles.gaugeFillWarn;
  return styles.gaugeFillOk;
}

export default function WholeBodyIkPlayground(): React.JSX.Element {
  const t = wholeBodyIkPlaygroundText();
  const baseId = useId().replace(/:/g, '');
  const model = DEFAULT_MODEL;
  const reachMax = maxArmReachM(model);

  const [params, setParams] = useState<PlaygroundParams>(() =>
    createPresetParams('coordinated_reach'),
  );
  const [stepIdx, setStepIdx] = useState<number>(112);
  const [playing, setPlaying] = useState<boolean>(false);
  const [showCounterpart, setShowCounterpart] = useState<boolean>(true);
  const [rightMetric, setRightMetric] = useState<RightAxisMetric>('sigma');
  const [isDraggingTarget, setIsDraggingTarget] = useState<boolean>(false);

  const wsSvgRef = useRef<SVGSVGElement | null>(null);
  const draggingPointerIdRef = useRef<number | null>(null);
  const frozenBoundsRef = useRef<WorldBounds | null>(null);

  // Dynamically compute all 4 standard presets & sub-variants (zero hardcoded literals).
  const referencePresets = useMemo(() => runAllReferencePresets(model), [model]);

  // Active simulation rollout
  const activeOutcome = useMemo(() => {
    const cfg = paramsToSimConfig(params);
    return simulateIkRolloutSafe(
      model,
      params.qInit,
      params.xDes,
      cfg,
      params.experiment,
      params.variant,
    );
  }, [model, params]);

  const activeRollout = activeOutcome.result;
  const maxStep = Math.max(0, activeRollout.trace.length - 1);
  const safeStepIdx = clamp(stepIdx, 0, maxStep);
  const activeRow = activeRollout.trace[safeStepIdx];

  // Counterpart comparison rollout for ghost trajectory overlay
  const counterpartRollout = useMemo(() => {
    if (!showCounterpart) return null;
    if (params.experiment === 'fixed_base_fail' || params.experiment === 'coordinated_reach') {
      const counterCfg = paramsToSimConfig({
        ...params,
        baseEnabled: !params.baseEnabled,
        k0Nullspace: !params.baseEnabled ? 1.2 : 0.0,
        weights: !params.baseEnabled ? [1.5, 1.5, 2.5, 1.0, 1.0, 1.0] : [2.0, 2.0, 3.0, 1.0, 1.0, 1.0],
        preferredQA: !params.baseEnabled ? [0.0, -0.9, 0.9] : null,
      });
      return simulateIkRolloutSafe(
        model,
        params.qInit,
        params.xDes,
        counterCfg,
        params.experiment,
        'counterpart',
      ).result;
    }
    if (params.experiment === 'joint_limit_nullspace') {
      return params.fixedDamping > 0
        ? referencePresets.jointLimitNullspace.variants.nullspace_exact_lambda0
        : referencePresets.jointLimitNullspace.variants.nullspace_damped_015;
    }
    return params.variant === 'fixed_damping_010'
      ? referencePresets.singularityDamping.variants.tiny_damping_1e4
      : referencePresets.singularityDamping.variants.fixed_damping_010;
  }, [showCounterpart, params, model, referencePresets]);

  // Step of peak velocity saturation for quick jump
  const peakSatStep = useMemo(() => {
    let bestStep = 0;
    let bestRatio = -1;
    for (let i = 0; i < activeRollout.trace.length; i++) {
      if (activeRollout.trace[i].rawSatRatio > bestRatio) {
        bestRatio = activeRollout.trace[i].rawSatRatio;
        bestStep = i;
      }
    }
    return bestStep;
  }, [activeRollout.trace]);

  // Playback interval respecting prefers-reduced-motion
  useEffect(() => {
    if (!playing) return;
    if (maxStep <= 0) {
      setPlaying(false);
      return;
    }
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const intervalMs = reducedMotion ? 140 : 45;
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

  const selectPreset = (experiment: ExperimentName, subVariant?: VariantName) => {
    setPlaying(false);
    const next = createPresetParams(experiment, subVariant, model);
    setParams(next);
    const cfg = paramsToSimConfig(next);
    const preview = simulateIkRolloutSafe(model, next.qInit, next.xDes, cfg, next.experiment, next.variant);
    setStepIdx(defaultStepForPreset(experiment, preview.result));
  };

  const updateParams = (patch: Partial<PlaygroundParams>, markCustom = true) => {
    setPlaying(false);
    setParams(prev => ({
      ...prev,
      ...patch,
      variant: markCustom ? 'custom' : (patch.variant ?? prev.variant),
    }));
  };

  const handleTogglePlay = () => {
    if (!playing && safeStepIdx >= maxStep) {
      setStepIdx(0);
    }
    setPlaying(prev => !prev);
  };

  // Current step kinematic & closed-form leakage inspection
  const curLinks = useMemo(() => linkPositions(model, activeRow.q), [model, activeRow.q]);
  const initLinks = useMemo(() => linkPositions(model, params.qInit), [model, params.qInit]);
  const curMargins = useMemo(
    () => jointLimitMargins(model, [activeRow.q[3], activeRow.q[4], activeRow.q[5]]),
    [model, activeRow.q],
  );

  const curKinematics = useMemo(() => {
    const jActive = params.baseEnabled
      ? wholeBodyJacobian(model, activeRow.q)
      : armWorldJacobian(model, activeRow.q);
    const ellipse = translationalManipulabilityEllipse(jActive);
    const err = taskPoseError(params.xDes, activeRow.xEe);
    const xDotDes: Vec3 = [params.kpPos * err[0], params.kpPos * err[1], params.kpOri * err[2]];
    const qArm: Vec3 = [activeRow.q[3], activeRow.q[4], activeRow.q[5]];
    const gradQA = jointLimitCenteringGradient(model, qArm, params.preferredQA);
    const xi0Full = buildSecondaryVelocity(
      params.k0Nullspace,
      gradQA,
      activeRow.damping,
      params.attenuateNullspaceByDamping,
      params.lambdaRefAttenuation,
    );
    const activeW = params.baseEnabled ? params.weights : params.weights.slice(3, 6);
    const activeXi0 = params.baseEnabled ? xi0Full : xi0Full.slice(3, 6);

    let leakNorm = activeRow.nullspaceLeakNorm;
    let closedFormResidual = 0.0;
    try {
      const vel = wholeBodyIkStepVelocity(jActive, xDotDes, activeW, activeRow.damping, activeXi0);
      const cf = closedFormNullspaceLeakage(jActive, activeW, activeRow.damping, activeXi0);
      leakNorm = vecNorm(vel.nullspaceLeakage);
      closedFormResidual = vecNorm([
        vel.nullspaceLeakage[0] - cf[0],
        vel.nullspaceLeakage[1] - cf[1],
        vel.nullspaceLeakage[2] - cf[2],
      ]);
    } catch {
      closedFormResidual = Number.NaN;
    }

    return {ellipse, leakNorm, closedFormResidual};
  }, [model, params, activeRow]);

  // =========================================================================
  // SVG #1: Isotropic 2D world-to-SVG projection (frozen during pointer drag)
  // =========================================================================
  const computedBounds = useMemo<WorldBounds>(() => {
    const base = baseBoundsForExperiment(params.experiment);
    const minX = Math.min(base.minX, params.xDes[0] - 0.35);
    const maxX = Math.max(base.maxX, params.xDes[0] + 0.35);
    const minY = Math.min(base.minY, params.xDes[1] - 0.35);
    const maxY = Math.max(base.maxY, params.xDes[1] + 0.35);
    return {minX, maxX, minY, maxY};
  }, [params.experiment, params.xDes]);

  const bounds: WorldBounds =
    isDraggingTarget && frozenBoundsRef.current ? frozenBoundsRef.current : computedBounds;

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

  const clientToWorld = (clientX: number, clientY: number): [number, number] | null => {
    const svg = wsSvgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const sx = ((clientX - rect.left) / rect.width) * WS_W;
    const sy = ((clientY - rect.top) / rect.height) * WS_H;
    const rawX = bounds.minX + (sx - wsOffX) / wsScale;
    const rawY = bounds.maxY - (sy - wsOffY) / wsScale;
    const x = Math.round(clamp(rawX, -1.2, 2.6) * 100) / 100;
    const y = Math.round(clamp(rawY, -1.2, 1.4) * 100) / 100;
    return [x, y];
  };

  const handleWsPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const pt = clientToWorld(e.clientX, e.clientY);
    if (!pt) return;
    frozenBoundsRef.current = bounds;
    draggingPointerIdRef.current = e.pointerId;
    setIsDraggingTarget(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointerId
    }
    updateParams({xDes: [pt[0], pt[1], params.xDes[2]]});
  };

  const handleWsPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingPointerIdRef.current !== e.pointerId) return;
    const pt = clientToWorld(e.clientX, e.clientY);
    if (!pt) return;
    updateParams({xDes: [pt[0], pt[1], params.xDes[2]]});
  };

  const endTargetDrag = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingPointerIdRef.current !== e.pointerId) return;
    draggingPointerIdRef.current = null;
    frozenBoundsRef.current = null;
    setIsDraggingTarget(false);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore if already released
    }
  };

  const handleTargetKeyDown = (e: React.KeyboardEvent<SVGGElement>) => {
    const stepM = e.shiftKey ? 0.01 : 0.05;
    let [nx, ny, nphi] = params.xDes;
    let handled = true;
    if (e.key === 'ArrowLeft') nx = Math.round(clamp(nx - stepM, -1.2, 2.6) * 100) / 100;
    else if (e.key === 'ArrowRight') nx = Math.round(clamp(nx + stepM, -1.2, 2.6) * 100) / 100;
    else if (e.key === 'ArrowUp') ny = Math.round(clamp(ny + stepM, -1.2, 1.4) * 100) / 100;
    else if (e.key === 'ArrowDown') ny = Math.round(clamp(ny - stepM, -1.2, 1.4) * 100) / 100;
    else if (e.key === '[') nphi = Math.round(wrapAngle(nphi + 0.1) * 100) / 100;
    else if (e.key === ']') nphi = Math.round(wrapAngle(nphi - 0.1) * 100) / 100;
    else handled = false;

    if (handled) {
      e.preventDefault();
      updateParams({xDes: [nx, ny, nphi]});
    }
  };

  const baseTrailStr = useMemo(
    () =>
      activeRollout.trace
        .slice(0, safeStepIdx + 1)
        .map(row => `${wx(row.q[0]).toFixed(1)},${wy(row.q[1]).toFixed(1)}`)
        .join(' '),
    [activeRollout.trace, safeStepIdx, bounds, wsScale, wsOffX, wsOffY],
  );

  const eeTrailStr = useMemo(
    () =>
      activeRollout.trace
        .slice(0, safeStepIdx + 1)
        .map(row => `${wx(row.xEe[0]).toFixed(1)},${wy(row.xEe[1]).toFixed(1)}`)
        .join(' '),
    [activeRollout.trace, safeStepIdx, bounds, wsScale, wsOffX, wsOffY],
  );

  const counterpartTrailStr = useMemo(() => {
    if (!counterpartRollout) return '';
    return counterpartRollout.trace
      .map(row => `${wx(row.xEe[0]).toFixed(1)},${wy(row.xEe[1]).toFixed(1)}`)
      .join(' ');
  }, [counterpartRollout, bounds, wsScale, wsOffX, wsOffY]);

  const xTicks: number[] = [];
  for (let v = Math.ceil(bounds.minX * 2) / 2; v <= bounds.maxX + 1e-6; v += 0.5) {
    xTicks.push(Math.round(v * 10) / 10);
  }
  const yTicks: number[] = [];
  for (let v = Math.ceil(bounds.minY * 2) / 2; v <= bounds.maxY + 1e-6; v += 0.5) {
    yTicks.push(Math.round(v * 10) / 10);
  }

  const distFromArmMount = Math.hypot(
    params.xDes[0] - curLinks.armBase[0],
    params.xDes[1] - curLinks.armBase[1],
  );
  const outOfReachFixed = !params.baseEnabled && distFromArmMount > reachMax + 1e-3;
  const nearSingularNow = activeRow.sigmaMinRaw < params.sigmaThreshold;

  // Clamped non-overlapping SVG pills inside 2D workspace
  const wsPills = useMemo(() => {
    const specs: PillSpec[] = [
      {
        id: 'base-start',
        label: t.pillBaseStart,
        rawX: wx(params.qInit[0]),
        rawY: wy(params.qInit[1]) + 28,
        w: estimateSvgPillWidth(t.pillBaseStart),
        h: 17,
        bgCls: styles.pillBgNeutral,
        textCls: styles.pillTextNeutral,
      },
      {
        id: 'target',
        label: t.pillTarget,
        rawX: wx(params.xDes[0]),
        rawY: wy(params.xDes[1]) - 22,
        w: estimateSvgPillWidth(t.pillTarget),
        h: 17,
        bgCls: styles.pillBgDanger,
        textCls: styles.pillTextDanger,
      },
    ];

    if (outOfReachFixed) {
      specs.push({
        id: 'out-of-reach',
        label: t.pillOutOfReach,
        rawX: wx(0.5 * (curLinks.armBase[0] + params.xDes[0])),
        rawY: wy(0.5 * (curLinks.armBase[1] + params.xDes[1])) - 24,
        w: estimateSvgPillWidth(t.pillOutOfReach),
        h: 17,
        bgCls: styles.pillBgWarn,
        textCls: styles.pillTextWarn,
      });
    } else if (nearSingularNow) {
      specs.push({
        id: 'near-singular',
        label: t.pillNearSingular,
        rawX: wx(curLinks.ee[0]),
        rawY: wy(curLinks.ee[1]) + 24,
        w: estimateSvgPillWidth(t.pillNearSingular),
        h: 17,
        bgCls: styles.pillBgWarn,
        textCls: styles.pillTextWarn,
      });
    }

    return placePillsNonOverlapping(specs, wsOffX, wsOffX + drawnW, wsOffY, wsOffY + drawnH);
  }, [
    params.qInit,
    params.xDes,
    outOfReachFixed,
    nearSingularNow,
    curLinks,
    wsOffX,
    wsOffY,
    drawnW,
    drawnH,
    t,
  ]);

  // =========================================================================
  // SVG #2: Joint Limits & Velocity Saturation computations
  // =========================================================================
  const prefQ = params.preferredQA ?? qAMid(model);
  const jointRows = [0, 1, 2].map(i => {
    const qMin = model.qAMin[i];
    const qMax = model.qAMax[i];
    const span = qMax - qMin;
    const val = activeRow.q[3 + i];
    const normPos = clamp((val - qMin) / span, 0, 1);
    const normPref = clamp((prefQ[i] - qMin) / span, 0, 1);
    const normZero = clamp((0 - qMin) / span, 0, 1);
    const margin = curMargins[i];
    const sub = i === 0 ? '₁' : i === 1 ? '₂' : '₃';
    return {
      idx: i,
      label: `q${sub} [${qMin.toFixed(1)}, +${qMax.toFixed(1)}] rad`,
      val,
      margin,
      normPos,
      normPref,
      normZero,
      y: 26 + i * 48,
    };
  });

  const satScaleMax = 3.0;
  const satFillFrac = clamp(activeRow.rawSatRatio / satScaleMax, 0, 1);
  const satOneX = G_TRACK_X + (1.0 / satScaleMax) * G_TRACK_W;
  const satY = 176;

  // =========================================================================
  // SVG #3: Dual-Axis Time Series computations
  // =========================================================================
  const plotW = C_W - C_PAD_L - C_PAD_R;
  const plotH = C_H - C_PAD_T - C_PAD_B;
  const nPts = activeRollout.trace.length;

  const {posMax, rightMax, errPolyline, rightPolyline, dampSegments} = useMemo(() => {
    let pMax = 0.05;
    let rMax = rightMetric === 'sigma' ? Math.max(0.15, params.sigmaThreshold * 1.6) : 0.25;
    for (let i = 0; i < nPts; i++) {
      const rec = activeRollout.trace[i];
      if (rec.posErrM > pMax) pMax = rec.posErrM;
      const rv = rightMetric === 'sigma' ? rec.sigmaMinRaw : rec.wRaw;
      if (rv > rMax) rMax = rv;
    }
    pMax *= 1.1;
    rMax *= 1.1;

    const denom = Math.max(1, nPts - 1);
    const cxFn = (i: number) => C_PAD_L + (i / denom) * plotW;
    const cyLeft = (v: number) => C_PAD_T + plotH - clamp(v / pMax, 0, 1) * plotH;
    const cyRight = (v: number) => C_PAD_T + plotH - clamp(v / rMax, 0, 1) * plotH;

    const errPts: string[] = [];
    const rightPts: string[] = [];
    const segs: Array<[number, number]> = [];
    let segStart: number | null = null;

    for (let i = 0; i < nPts; i++) {
      const rec = activeRollout.trace[i];
      const px = cxFn(i).toFixed(1);
      errPts.push(`${px},${cyLeft(rec.posErrM).toFixed(1)}`);
      const rv = rightMetric === 'sigma' ? rec.sigmaMinRaw : rec.wRaw;
      rightPts.push(`${px},${cyRight(rv).toFixed(1)}`);
      const inZone = rec.sigmaMinRaw < params.sigmaThreshold;
      if (inZone && segStart === null) {
        segStart = i;
      } else if (!inZone && segStart !== null) {
        segs.push([segStart, i - 1]);
        segStart = null;
      }
    }
    if (segStart !== null) {
      segs.push([segStart, nPts - 1]);
    }

    return {
      posMax: pMax,
      rightMax: rMax,
      errPolyline: errPts.join(' '),
      rightPolyline: rightPts.join(' '),
      dampSegments: segs,
    };
  }, [activeRollout.trace, nPts, rightMetric, params.sigmaThreshold, plotW, plotH]);

  const cxStep = (i: number) => C_PAD_L + (i / Math.max(1, nPts - 1)) * plotW;
  const cyErr = (v: number) => C_PAD_T + plotH - clamp(v / posMax, 0, 1) * plotH;
  const cyRight = (v: number) => C_PAD_T + plotH - clamp(v / rightMax, 0, 1) * plotH;

  const handleCurveClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const sx = ((e.clientX - rect.left) / rect.width) * C_W;
    const frac = clamp((sx - C_PAD_L) / plotW, 0, 1);
    const targetStep = Math.round(frac * maxStep);
    setPlaying(false);
    setStepIdx(targetStep);
  };

  // Pose geometry for SVG #1
  const basePx = wx(curLinks.base[0]);
  const basePy = wy(curLinks.base[1]);
  const armBasePx = wx(curLinks.armBase[0]);
  const armBasePy = wy(curLinks.armBase[1]);
  const j2Px = wx(curLinks.joint2[0]);
  const j2Py = wy(curLinks.joint2[1]);
  const j3Px = wx(curLinks.joint3[0]);
  const j3Py = wy(curLinks.joint3[1]);
  const eePx = wx(curLinks.ee[0]);
  const eePy = wy(curLinks.ee[1]);
  const baseDegSvg = (-activeRow.q[2] * 180) / Math.PI;
  const ellipseDegSvg = (-curKinematics.ellipse.angleRad * 180) / Math.PI;
  const ellipseRxPx = Math.max(2, wr(curKinematics.ellipse.semiMajor * ELLIPSE_VISUAL_SCALE_M));
  const ellipseRyPx = Math.max(1.5, wr(curKinematics.ellipse.semiMinor * ELLIPSE_VISUAL_SCALE_M));

  const targetPx = wx(params.xDes[0]);
  const targetPy = wy(params.xDes[1]);
  const targetArrowX = targetPx + Math.cos(params.xDes[2]) * 22;
  const targetArrowY = targetPy - Math.sin(params.xDes[2]) * 22;
  const eeArrowX = eePx + Math.cos(activeRow.xEe[2]) * 18;
  const eeArrowY = eePy - Math.sin(activeRow.xEe[2]) * 18;

  const currentGainBound =
    activeRow.damping > 0 ? 1.0 / (2.0 * activeRow.damping) : Number.POSITIVE_INFINITY;

  const [finalPosErrCheck] = poseErrorNorms(
    taskPoseError(params.xDes, forwardKinematics(model, activeRollout.finalQ)),
  );

  const errToneCls =
    activeRow.posErrM <= 0.005
      ? styles.valSafe
      : activeRow.posErrM <= 0.1
        ? styles.valWarn
        : styles.valDanger;
  const sigToneCls =
    activeRow.sigmaMinRaw < params.sigmaThreshold
      ? styles.valDanger
      : activeRow.sigmaMinRaw < 0.2
        ? styles.valWarn
        : styles.valSafe;
  const marginToneCls =
    activeRow.limitMarginMin < 0.1
      ? styles.valDanger
      : activeRow.limitMarginMin < 0.2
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
            className={`${styles.stateBadge} ${
              activeOutcome.singularAborted
                ? styles.badgeDanger
                : activeRollout.converged
                  ? styles.badgeSuccess
                  : styles.badgeWarn
            }`}
            role="status"
            aria-live="polite">
            {activeOutcome.singularAborted ? (
              <AlertOctagon size={14} aria-hidden="true" />
            ) : activeRollout.converged ? (
              <ShieldCheck size={14} aria-hidden="true" />
            ) : (
              <AlertTriangle size={14} aria-hidden="true" />
            )}
            {activeOutcome.singularAborted
              ? t.badgeSingularStop
              : activeRollout.converged && activeRollout.convergeStep !== null
                ? fillTpl(t.badgeConvergedFmt, {step: activeRollout.convergeStep})
                : t.badgeNotConverged}
          </span>

          <span
            className={`${styles.stateBadge} ${
              params.baseEnabled ? styles.badgeInfo : styles.badgeWarn
            }`}>
            <Move3d size={13} aria-hidden="true" />
            {params.baseEnabled ? t.badgeModeWholeBody : t.badgeModeFixedBase}
          </span>

          <span className={`${styles.stateBadge} ${styles.badgeInfo}`}>
            <Activity size={13} aria-hidden="true" />
            {params.useAdaptiveDamping
              ? t.badgeAdaptiveDamping
              : fillTpl(t.badgeFixedDampingFmt, {val: fmtLambdaChip(params.fixedDamping)})}
          </span>

          {activeRollout.saturationSteps > 0 && (
            <span className={`${styles.stateBadge} ${styles.badgeWarn}`}>
              {fillTpl(t.badgeSatCountFmt, {count: activeRollout.saturationSteps})}
            </span>
          )}
        </div>
      </figcaption>

      <div className={styles.interactiveBody} data-markdown-exclude>
        {/* Presets & Sub-variant Quick Switcher */}
        <section className={styles.presetSection} aria-label={t.controlsRegionLabel}>
          <div className={styles.presetTopRow}>
            <span className={styles.sectionLabel}>{t.presetsLabel}</span>
            <button
              type="button"
              className={styles.actionBtn}
              onClick={() => selectPreset(params.experiment)}>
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
                aria-pressed={params.experiment === expName}
                onClick={() => selectPreset(expName)}>
                {t.presets[expName]}
              </button>
            ))}
          </div>

          {/* Contextual sub-variant quick chips */}
          <div className={styles.subVariantBar}>
            <span className={styles.subVariantLabel}>{t.subVariantsLabel}</span>
            <div className={styles.subVariantChips}>
              {(params.experiment === 'fixed_base_fail' ||
                params.experiment === 'coordinated_reach') && (
                <>
                  <button
                    type="button"
                    className={styles.chipBtn}
                    aria-pressed={params.experiment === 'fixed_base_fail' && !params.baseEnabled}
                    onClick={() => selectPreset('fixed_base_fail')}>
                    {t.compareToFixedBaseBtn}
                  </button>
                  <button
                    type="button"
                    className={styles.chipBtn}
                    aria-pressed={params.experiment === 'coordinated_reach' && params.baseEnabled}
                    onClick={() => selectPreset('coordinated_reach')}>
                    {t.compareToWholeBodyBtn}
                  </button>
                </>
              )}

              {params.experiment === 'joint_limit_nullspace' && (
                <>
                  {(
                    [
                      'no_nullspace',
                      'nullspace_exact_lambda0',
                      'nullspace_damped_015',
                    ] as const satisfies readonly NullspaceVariant[]
                  ).map(v => (
                    <button
                      key={v}
                      type="button"
                      className={styles.chipBtn}
                      aria-pressed={
                        params.variant === v && !params.attenuateNullspaceByDamping
                      }
                      onClick={() => selectPreset('joint_limit_nullspace', v)}>
                      {t.nullspaceVariants[v]}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={styles.chipBtn}
                    aria-pressed={
                      params.fixedDamping === 0.15 &&
                      params.k0Nullspace === 4.0 &&
                      params.attenuateNullspaceByDamping
                    }
                    onClick={() => {
                      const base = createPresetParams(
                        'joint_limit_nullspace',
                        'nullspace_damped_015',
                        model,
                      );
                      setPlaying(false);
                      setParams({
                        ...base,
                        attenuateNullspaceByDamping: true,
                        variant: 'custom',
                      });
                      setStepIdx(base.steps - 1);
                    }}>
                    {t.variantNullspaceDampedAtten}
                  </button>
                </>
              )}

              {params.experiment === 'singularity_damping' &&
                (
                  [
                    'tiny_damping_1e4',
                    'fixed_damping_010',
                    'adaptive_damping',
                  ] as const satisfies readonly SingularityVariant[]
                ).map(v => (
                  <button
                    key={v}
                    type="button"
                    className={styles.chipBtn}
                    aria-pressed={params.variant === v}
                    onClick={() => selectPreset('singularity_damping', v)}>
                    {t.singularityVariants[v]}
                  </button>
                ))}
            </div>

            <label className={styles.toggleRow}>
              <input
                type="checkbox"
                checked={showCounterpart}
                onChange={e => setShowCounterpart(e.target.checked)}
              />
              <span>{t.overlayCounterpartLabel}</span>
            </label>
          </div>

          <p className={styles.presetHint}>{t.presetHints[params.experiment]}</p>
        </section>

        {activeOutcome.singularAborted && (
          <div className={styles.alertBanner} role="alert">
            <AlertOctagon size={16} aria-hidden="true" />
            <span>{t.singularAlertBanner}</span>
          </div>
        )}

        {/* Playback & Timeline Scrubber */}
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
                setStepIdx(Number(e.target.value));
              }}
            />
            <span className={styles.scrubReadout}>
              {fillTpl(t.timelineReadoutFmt, {
                step: safeStepIdx,
                total: maxStep,
                t: fmtNum(activeRow.tS, 2),
              })}
            </span>
          </div>

          <div className={styles.jumpRow}>
            <button
              type="button"
              className={styles.actionBtn}
              onClick={() => {
                setPlaying(false);
                setStepIdx(0);
              }}>
              {t.jumpStartLabel}
            </button>
            {activeRollout.convergeStep !== null && (
              <button
                type="button"
                className={styles.actionBtn}
                onClick={() => {
                  setPlaying(false);
                  setStepIdx(clamp(activeRollout.convergeStep!, 0, maxStep));
                }}>
                {fillTpl(t.jumpConvergeFmt, {step: activeRollout.convergeStep})}
              </button>
            )}
            {activeRollout.saturationSteps > 0 && (
              <button
                type="button"
                className={styles.actionBtn}
                onClick={() => {
                  setPlaying(false);
                  setStepIdx(peakSatStep);
                }}>
                {fillTpl(t.jumpPeakSatFmt, {step: peakSatStep})}
              </button>
            )}
            <button
              type="button"
              className={styles.actionBtn}
              onClick={() => {
                setPlaying(false);
                setStepIdx(maxStep);
              }}>
              {t.jumpEndLabel}
            </button>
          </div>
        </div>

        {/* Main 2-column Workspace: Left Controls + Right 3 SVG Visualizations */}
        <div className={styles.workspaceGrid}>
          {/* Left Controls Column */}
          <div className={styles.controlsCol}>
            <h4 className={styles.panelTitle}>
              <Sliders size={15} aria-hidden="true" />
              {t.paramsTitle}
            </h4>

            {/* Target Pose Sliders */}
            <div className={styles.controlGroup}>
              <span className={styles.miniLabel}>{t.targetSectionLabel}</span>
              <div className={styles.sliderList}>
                <div className={styles.sliderRow}>
                  <div className={styles.sliderHead}>
                    <label htmlFor={`${baseId}-xdes`}>{t.targetXLabel}</label>
                    <span className={styles.sliderValue}>
                      {fillTpl(t.metersFmt, {val: fmtNum(params.xDes[0], 2)})}
                    </span>
                  </div>
                  <input
                    id={`${baseId}-xdes`}
                    type="range"
                    min={-1.2}
                    max={2.6}
                    step={0.01}
                    value={clamp(params.xDes[0], -1.2, 2.6)}
                    onChange={e =>
                      updateParams({
                        xDes: [Number(e.target.value), params.xDes[1], params.xDes[2]],
                      })
                    }
                  />
                </div>

                <div className={styles.sliderRow}>
                  <div className={styles.sliderHead}>
                    <label htmlFor={`${baseId}-ydes`}>{t.targetYLabel}</label>
                    <span className={styles.sliderValue}>
                      {fillTpl(t.metersFmt, {val: fmtNum(params.xDes[1], 2)})}
                    </span>
                  </div>
                  <input
                    id={`${baseId}-ydes`}
                    type="range"
                    min={-1.2}
                    max={1.4}
                    step={0.01}
                    value={clamp(params.xDes[1], -1.2, 1.4)}
                    onChange={e =>
                      updateParams({
                        xDes: [params.xDes[0], Number(e.target.value), params.xDes[2]],
                      })
                    }
                  />
                </div>

                <div className={styles.sliderRow}>
                  <div className={styles.sliderHead}>
                    <label htmlFor={`${baseId}-phides`}>{t.targetPhiLabel}</label>
                    <span className={styles.sliderValue}>
                      {fillTpl(t.radFmt, {val: fmtSigned(params.xDes[2], 2)})}
                    </span>
                  </div>
                  <input
                    id={`${baseId}-phides`}
                    type="range"
                    min={-3.14}
                    max={3.14}
                    step={0.02}
                    value={clamp(params.xDes[2], -3.14, 3.14)}
                    onChange={e =>
                      updateParams({
                        xDes: [params.xDes[0], params.xDes[1], Number(e.target.value)],
                      })
                    }
                  />
                </div>
              </div>
              <p className={styles.fieldHint}>{t.targetDragHint}</p>
            </div>

            {/* Base Coordination Toggle */}
            <div className={styles.controlGroup}>
              <span className={styles.miniLabel}>{t.modeLabel}</span>
              <div className={styles.segGrid2} role="group" aria-label={t.modeLabel}>
                <button
                  type="button"
                  className={styles.segBtn}
                  aria-pressed={!params.baseEnabled}
                  onClick={() => updateParams({baseEnabled: false})}>
                  {t.modeFixedBase}
                </button>
                <button
                  type="button"
                  className={styles.segBtn}
                  aria-pressed={params.baseEnabled}
                  onClick={() => updateParams({baseEnabled: true})}>
                  {t.modeWholeBody}
                </button>
              </div>
            </div>

            {/* Nullspace & Damping Attenuation */}
            <div className={styles.controlGroup}>
              <span className={styles.miniLabel}>{t.nullspaceSectionLabel}</span>
              <label className={styles.toggleRow}>
                <input
                  type="checkbox"
                  checked={params.k0Nullspace > 0}
                  onChange={e =>
                    updateParams({
                      k0Nullspace: e.target.checked
                        ? params.experiment === 'joint_limit_nullspace'
                          ? 4.0
                          : 1.2
                        : 0.0,
                    })
                  }
                />
                <span>{t.nullspaceToggleLabel}</span>
              </label>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-k0`}>{t.nullspaceGainLabel}</label>
                  <span className={styles.sliderValue}>{fmtNum(params.k0Nullspace, 1)}</span>
                </div>
                <input
                  id={`${baseId}-k0`}
                  type="range"
                  min={0}
                  max={5.0}
                  step={0.1}
                  value={params.k0Nullspace}
                  onChange={e => updateParams({k0Nullspace: Number(e.target.value)})}
                />
              </div>

              <label className={styles.toggleRow}>
                <input
                  type="checkbox"
                  checked={params.attenuateNullspaceByDamping}
                  onChange={e =>
                    updateParams({attenuateNullspaceByDamping: e.target.checked})
                  }
                />
                <span>{t.nullspaceAttenLabel}</span>
              </label>

              {!params.baseEnabled && (
                <p className={styles.fieldHint}>{t.nullspaceFixedBaseHint}</p>
              )}

              <p className={styles.monoCallout}>
                {fillTpl(t.nullspaceOneStepFmt, {
                  leak: fmtSci(curKinematics.leakNorm, 2),
                  err: fmtSci(curKinematics.closedFormResidual, 2),
                })}
              </p>
            </div>

            {/* Damping Mode & Lambda Controls */}
            <div className={styles.controlGroup}>
              <span className={styles.miniLabel}>{t.dampingSectionLabel}</span>
              <div className={styles.segGrid2} role="group" aria-label={t.dampingSectionLabel}>
                <button
                  type="button"
                  className={styles.segBtn}
                  aria-pressed={!params.useAdaptiveDamping}
                  onClick={() => updateParams({useAdaptiveDamping: false})}>
                  {t.dampingModeFixed}
                </button>
                <button
                  type="button"
                  className={styles.segBtn}
                  aria-pressed={params.useAdaptiveDamping}
                  onClick={() => updateParams({useAdaptiveDamping: true})}>
                  {t.dampingModeAdaptive}
                </button>
              </div>

              {!params.useAdaptiveDamping ? (
                <div className={styles.sliderRow}>
                  <div className={styles.sliderHead}>
                    <label htmlFor={`${baseId}-lam-fixed`}>{t.dampingFixedLabel}</label>
                    <span className={styles.sliderValue}>
                      {params.fixedDamping === 1e-4
                        ? '1e-4'
                        : fmtNum(params.fixedDamping, 3)}
                    </span>
                  </div>
                  <input
                    id={`${baseId}-lam-fixed`}
                    type="range"
                    min={0}
                    max={0.3}
                    step={0.005}
                    value={clamp(params.fixedDamping, 0, 0.3)}
                    onChange={e => updateParams({fixedDamping: Number(e.target.value)})}
                  />
                </div>
              ) : (
                <div className={styles.sliderList}>
                  <div className={styles.sliderRow}>
                    <div className={styles.sliderHead}>
                      <label htmlFor={`${baseId}-lam-max`}>{t.dampingLambdaMaxLabel}</label>
                      <span className={styles.sliderValue}>{fmtNum(params.lambdaMax, 2)}</span>
                    </div>
                    <input
                      id={`${baseId}-lam-max`}
                      type="range"
                      min={0.05}
                      max={0.4}
                      step={0.01}
                      value={params.lambdaMax}
                      onChange={e => updateParams({lambdaMax: Number(e.target.value)})}
                    />
                  </div>
                  <div className={styles.sliderRow}>
                    <div className={styles.sliderHead}>
                      <label htmlFor={`${baseId}-sig-thr`}>{t.dampingSigmaThrLabel}</label>
                      <span className={styles.sliderValue}>
                        {fmtNum(params.sigmaThreshold, 2)}
                      </span>
                    </div>
                    <input
                      id={`${baseId}-sig-thr`}
                      type="range"
                      min={0.02}
                      max={0.2}
                      step={0.01}
                      value={params.sigmaThreshold}
                      onChange={e => updateParams({sigmaThreshold: Number(e.target.value)})}
                    />
                  </div>
                </div>
              )}

              <span className={styles.fieldHint}>{t.dampingQuickLabel}</span>
              <div className={styles.quickRow4} role="group" aria-label={t.dampingQuickLabel}>
                {QUICK_LAMBDAS.map(lamVal => (
                  <button
                    key={lamVal}
                    type="button"
                    className={styles.quickChip}
                    aria-pressed={
                      !params.useAdaptiveDamping && Math.abs(params.fixedDamping - lamVal) < 1e-9
                    }
                    onClick={() =>
                      updateParams({
                        useAdaptiveDamping: false,
                        fixedDamping: lamVal,
                      })
                    }>
                    λ={fmtLambdaChip(lamVal)}
                  </button>
                ))}
              </div>

              <p className={styles.monoCallout}>
                {activeRow.damping > 0
                  ? fillTpl(t.dampingGainBoundFmt, {
                      lam:
                        activeRow.damping < 1e-3
                          ? activeRow.damping.toExponential(1)
                          : fmtNum(activeRow.damping, 4),
                      bound: fmtNum(currentGainBound, 2),
                    })
                  : t.dampingGainUnbounded}
              </p>
            </div>
          </div>

          {/* Right Viewport Column: 3 SVG Panels */}
          <div className={styles.viewportCol}>
            {/* SVG #1: 2D Top-Down Workspace */}
            <div className={styles.chartBlock}>
              <div className={styles.chartHeader}>
                <h4 className={styles.panelTitle}>
                  <Compass size={15} aria-hidden="true" />
                  {t.wsTitle}
                </h4>
                <span className={styles.tagPill}>
                  {fillTpl(t.wsTagFmt, {
                    reach: fmtNum(reachMax, 2),
                    dist: fmtNum(distFromArmMount, 2),
                  })}
                </span>
              </div>

              <div className={styles.svgFrame}>
                <svg
                  ref={wsSvgRef}
                  role="group"
                  aria-label={t.wsAriaLabel}
                  viewBox={`0 0 ${WS_W} ${WS_H}`}
                  className={`${styles.sceneSvg} ${styles.interactiveSvg}`}
                  onPointerDown={handleWsPointerDown}
                  onPointerMove={handleWsPointerMove}
                  onPointerUp={endTargetDrag}
                  onPointerCancel={endTargetDrag}>
                  <defs>
                    <clipPath id={`${baseId}-ws-clip`}>
                      <rect x={wsOffX} y={wsOffY} width={drawnW} height={drawnH} />
                    </clipPath>
                  </defs>

                  <rect
                    x={wsOffX}
                    y={wsOffY}
                    width={drawnW}
                    height={drawnH}
                    className={styles.plotBg}
                  />

                  {/* Grid & Axis Ticks */}
                  {xTicks.map(v => {
                    const px = wx(v);
                    if (px < wsOffX - 1 || px > wsOffX + drawnW + 1) return null;
                    return (
                      <g key={`x-${v}`}>
                        <line
                          x1={px}
                          y1={wsOffY}
                          x2={px}
                          y2={wsOffY + drawnH}
                          className={styles.gridLine}
                        />
                        <text
                          x={px}
                          y={wsOffY + drawnH + 15}
                          textAnchor="middle"
                          className={styles.axisLabel}>
                          {v.toFixed(1)}
                        </text>
                      </g>
                    );
                  })}
                  {yTicks.map(v => {
                    const py = wy(v);
                    if (py < wsOffY - 1 || py > wsOffY + drawnH + 1) return null;
                    return (
                      <g key={`y-${v}`}>
                        <line
                          x1={wsOffX}
                          y1={py}
                          x2={wsOffX + drawnW}
                          y2={py}
                          className={styles.gridLine}
                        />
                        <text
                          x={wsOffX - 6}
                          y={py + 3}
                          textAnchor="end"
                          className={styles.axisLabel}>
                          {v.toFixed(1)}
                        </text>
                      </g>
                    );
                  })}
                  <text
                    x={wsOffX + drawnW}
                    y={wsOffY + drawnH + 28}
                    textAnchor="end"
                    className={styles.axisLabel}>
                    x (m)
                  </text>
                  <text x={wsOffX - 6} y={wsOffY - 7} textAnchor="end" className={styles.axisLabel}>
                    y (m)
                  </text>

                  <g clipPath={`url(#${baseId}-ws-clip)`}>
                    {/* Initial arm max-reach reference circle */}
                    <circle
                      cx={wx(initLinks.armBase[0])}
                      cy={wy(initLinks.armBase[1])}
                      r={wr(reachMax)}
                      className={styles.reachCircleInit}
                    />

                    {/* Current arm max-reach circle (moves with mobile base!) */}
                    <circle
                      cx={armBasePx}
                      cy={armBasePy}
                      r={wr(reachMax)}
                      className={outOfReachFixed ? styles.reachCircleOut : styles.reachCircleNow}
                    />

                    {/* Counterpart comparison EE trajectory */}
                    {counterpartTrailStr && (
                      <polyline
                        points={counterpartTrailStr}
                        className={styles.counterpartTrail}
                      />
                    )}

                    {/* Base & EE trails */}
                    {baseTrailStr && (
                      <polyline points={baseTrailStr} className={styles.baseTrail} />
                    )}
                    {eeTrailStr && <polyline points={eeTrailStr} className={styles.eeTrail} />}

                    {/* Start base marker */}
                    <circle
                      cx={wx(params.qInit[0])}
                      cy={wy(params.qInit[1])}
                      r={4}
                      className={styles.startDot}
                    />

                    {/* 2x2 Translational Manipulability Ellipse centered at EE */}
                    <g transform={`translate(${eePx.toFixed(1)} ${eePy.toFixed(1)}) rotate(${ellipseDegSvg.toFixed(2)})`}>
                      <ellipse
                        cx={0}
                        cy={0}
                        rx={ellipseRxPx}
                        ry={ellipseRyPx}
                        className={
                          nearSingularNow ? styles.ellipseSingular : styles.ellipseHealthy
                        }
                      />
                      <line
                        x1={-ellipseRxPx}
                        y1={0}
                        x2={ellipseRxPx}
                        y2={0}
                        className={styles.ellipseAxis}
                      />
                      <line
                        x1={0}
                        y1={-ellipseRyPx}
                        x2={0}
                        y2={ellipseRyPx}
                        className={styles.ellipseAxis}
                      />
                    </g>

                    {/* Omnidirectional Mobile Base Chassis */}
                    <g transform={`translate(${basePx.toFixed(1)} ${basePy.toFixed(1)}) rotate(${baseDegSvg.toFixed(2)})`}>
                      <rect
                        x={-wr(0.24)}
                        y={-wr(0.18)}
                        width={wr(0.48)}
                        height={wr(0.36)}
                        rx={6}
                        className={
                          params.baseEnabled ? styles.baseChassis : styles.baseChassisFixed
                        }
                      />
                      {/* 4 corner omni-wheels */}
                      <rect x={-wr(0.21)} y={-wr(0.21)} width={wr(0.12)} height={wr(0.05)} rx={1.5} className={styles.baseWheel} />
                      <rect x={wr(0.09)} y={-wr(0.21)} width={wr(0.12)} height={wr(0.05)} rx={1.5} className={styles.baseWheel} />
                      <rect x={-wr(0.21)} y={wr(0.16)} width={wr(0.12)} height={wr(0.05)} rx={1.5} className={styles.baseWheel} />
                      <rect x={wr(0.09)} y={wr(0.16)} width={wr(0.12)} height={wr(0.05)} rx={1.5} className={styles.baseWheel} />
                      {/* Heading chevron */}
                      <polyline
                        points={`${(-wr(0.04)).toFixed(1)},${(-wr(0.07)).toFixed(1)} ${wr(0.08).toFixed(1)},0 ${(-wr(0.04)).toFixed(1)},${wr(0.07).toFixed(1)}`}
                        className={styles.baseHeading}
                      />
                    </g>

                    {/* Rigid mount strut from base center to arm mount */}
                    <line
                      x1={basePx}
                      y1={basePy}
                      x2={armBasePx}
                      y2={armBasePy}
                      className={styles.mountStrut}
                    />

                    {/* 3-Link Planar Arm */}
                    <line
                      x1={armBasePx}
                      y1={armBasePy}
                      x2={j2Px}
                      y2={j2Py}
                      className={styles.armLink1}
                    />
                    <line
                      x1={j2Px}
                      y1={j2Py}
                      x2={j3Px}
                      y2={j3Py}
                      className={styles.armLink2}
                    />
                    <line
                      x1={j3Px}
                      y1={j3Py}
                      x2={eePx}
                      y2={eePy}
                      className={styles.armLink3}
                    />

                    {/* Joint discs colored by joint limit margin */}
                    <circle
                      cx={armBasePx}
                      cy={armBasePy}
                      r={6.2}
                      className={jointHealthClass(curMargins[0])}
                    />
                    <circle
                      cx={j2Px}
                      cy={j2Py}
                      r={5.6}
                      className={jointHealthClass(curMargins[1])}
                    />
                    <circle
                      cx={j3Px}
                      cy={j3Py}
                      r={5.2}
                      className={jointHealthClass(curMargins[2])}
                    />

                    {/* End-effector marker & orientation tick */}
                    <line
                      x1={eePx}
                      y1={eePy}
                      x2={eeArrowX}
                      y2={eeArrowY}
                      className={styles.eeHeading}
                    />
                    <circle cx={eePx} cy={eePy} r={5} className={styles.eeDot} />

                    {/* Draggable & keyboard-accessible Target Pose Handle */}
                    <g
                      className={styles.targetHandle}
                      tabIndex={0}
                      role="slider"
                      aria-label={fillTpl(t.targetHandleAriaFmt, {
                        x: fmtNum(params.xDes[0], 2),
                        y: fmtNum(params.xDes[1], 2),
                        phi: fmtNum(params.xDes[2], 2),
                      })}
                      aria-valuemin={-1.2}
                      aria-valuemax={2.6}
                      aria-valuenow={params.xDes[0]}
                      onKeyDown={handleTargetKeyDown}>
                      <circle cx={targetPx} cy={targetPy} r={22} fill="transparent" />
                      <circle cx={targetPx} cy={targetPy} r={15} className={styles.targetFocusRing} />
                      <circle cx={targetPx} cy={targetPy} r={10} className={styles.targetRing} />
                      <line
                        x1={targetPx - 7}
                        y1={targetPy}
                        x2={targetPx + 7}
                        y2={targetPy}
                        className={styles.targetCross}
                      />
                      <line
                        x1={targetPx}
                        y1={targetPy - 7}
                        x2={targetPx}
                        y2={targetPy + 7}
                        className={styles.targetCross}
                      />
                      <line
                        x1={targetPx}
                        y1={targetPy}
                        x2={targetArrowX}
                        y2={targetArrowY}
                        className={styles.targetHeading}
                      />
                    </g>

                    {/* Non-overlapping clamped pills */}
                    {wsPills.map(pill => (
                      <g key={pill.id}>
                        <rect
                          x={pill.x - pill.w * 0.5}
                          y={pill.y - pill.h * 0.5}
                          width={pill.w}
                          height={pill.h}
                          rx={4.5}
                          className={pill.bgCls}
                        />
                        <text
                          x={pill.x}
                          y={pill.y + 3}
                          textAnchor="middle"
                          className={pill.textCls}>
                          {pill.label}
                        </text>
                      </g>
                    ))}
                  </g>

                  <rect
                    x={wsOffX}
                    y={wsOffY}
                    width={drawnW}
                    height={drawnH}
                    className={styles.axisBorder}
                  />
                </svg>

                {/* Regular-flow footer below SVG #1 */}
                <div className={styles.canvasFooter}>
                  <div className={styles.legendRow}>
                    <span>
                      <i className={`${styles.swatchLine} ${styles.swatchBaseTrail}`} />
                      {t.legendBaseTrail}
                    </span>
                    <span>
                      <i className={`${styles.swatchLine} ${styles.swatchEeTrail}`} />
                      {t.legendEeTrail}
                    </span>
                    {showCounterpart && (
                      <span>
                        <i className={`${styles.swatchLine} ${styles.swatchCounterpart}`} />
                        {t.legendCounterpart}
                      </span>
                    )}
                    <span>
                      <i className={`${styles.swatchLine} ${styles.swatchReachNow}`} />
                      {t.legendReachNow}
                    </span>
                    <span>
                      <i className={`${styles.swatchLine} ${styles.swatchReachInit}`} />
                      {t.legendReachInit}
                    </span>
                    <span>
                      <i className={`${styles.swatchBox} ${styles.swatchEllipse}`} />
                      {t.legendEllipse}
                    </span>
                    <span>{t.legendJointHealth}</span>
                  </div>
                  <p className={styles.inspectMeta}>
                    {fillTpl(t.wsFootnoteFmt, {
                      xb: fmtNum(activeRow.q[0], 3),
                      yb: fmtNum(activeRow.q[1], 3),
                      thb: fmtSigned(activeRow.q[2], 3),
                      xee: fmtNum(activeRow.xEe[0], 3),
                      yee: fmtNum(activeRow.xEe[1], 3),
                      phiee: fmtSigned(activeRow.xEe[2], 3),
                      a: fmtNum(curKinematics.ellipse.semiMajor, 3),
                      b: fmtNum(curKinematics.ellipse.semiMinor, 3),
                    })}
                  </p>
                </div>
              </div>
            </div>

            {/* SVG #2: Arm Joint Limits & Velocity Saturation */}
            <div className={styles.chartBlock}>
              <div className={styles.chartHeader}>
                <h4 className={styles.panelTitle}>
                  <Gauge size={15} aria-hidden="true" />
                  {t.jointsTitle}
                </h4>
                <span className={styles.tagPill}>
                  {fillTpl(t.jointsTagFmt, {
                    h: fmtNum(activeRow.hLimit, 5),
                    margin: fmtNum(activeRow.limitMarginMin * 100, 1),
                  })}
                </span>
              </div>

              <div className={styles.svgFrame}>
                <svg
                  role="group"
                  aria-label={t.jointsAriaLabel}
                  viewBox={`0 0 ${G_W} ${G_H}`}
                  className={styles.sceneSvg}>
                  {jointRows.map(row => {
                    const trackY = row.y;
                    const trackH = 18;
                    const dangerW = G_TRACK_W * 0.1;
                    const curX = G_TRACK_X + row.normPos * G_TRACK_W;
                    const prefX = G_TRACK_X + row.normPref * G_TRACK_W;
                    const zeroX = G_TRACK_X + row.normZero * G_TRACK_W;
                    const fillStart = Math.min(prefX, curX);
                    const fillWidth = Math.max(2, Math.abs(curX - prefX));
                    return (
                      <g key={row.idx}>
                        <text
                          x={G_LABEL_X}
                          y={trackY + 12.5}
                          className={styles.gaugeLabel}>
                          {row.label}
                        </text>
                        <rect
                          x={G_TRACK_X}
                          y={trackY}
                          width={G_TRACK_W}
                          height={trackH}
                          rx={5}
                          className={styles.gaugeTrack}
                        />
                        {/* Outer 10% limit caution zones */}
                        <rect
                          x={G_TRACK_X + 1}
                          y={trackY + 1}
                          width={dangerW}
                          height={trackH - 2}
                          rx={4}
                          className={styles.gaugeDangerZone}
                        />
                        <rect
                          x={G_TRACK_X + G_TRACK_W - dangerW - 1}
                          y={trackY + 1}
                          width={dangerW}
                          height={trackH - 2}
                          rx={4}
                          className={styles.gaugeDangerZone}
                        />
                        {/* Deviation bar from preferred center */}
                        <rect
                          x={fillStart}
                          y={trackY + 5}
                          width={fillWidth}
                          height={trackH - 10}
                          rx={3}
                          className={barFillClass(row.margin)}
                          opacity={0.7}
                        />
                        {/* Zero tick */}
                        <line
                          x1={zeroX}
                          y1={trackY - 2}
                          x2={zeroX}
                          y2={trackY + trackH + 2}
                          className={styles.gaugeZeroTick}
                        />
                        {/* Preferred posture tick */}
                        <line
                          x1={prefX}
                          y1={trackY - 3}
                          x2={prefX}
                          y2={trackY + trackH + 3}
                          className={styles.gaugePrefTick}
                        />
                        {/* Current joint angle marker */}
                        <circle
                          cx={curX}
                          cy={trackY + trackH * 0.5}
                          r={6.2}
                          className={jointHealthClass(row.margin)}
                        />
                        <text
                          x={G_VAL_X}
                          y={trackY + 12.5}
                          textAnchor="end"
                          className={styles.gaugeValue}>
                          {fmtSigned(row.val, 2)} rad ({fmtNum(row.margin * 100, 1)}%)
                        </text>
                      </g>
                    );
                  })}

                  {/* Row 4: Unified Velocity Saturation Ratio */}
                  <g>
                    <text x={G_LABEL_X} y={satY + 12.5} className={styles.gaugeLabel}>
                      {t.trackSatLabel}
                    </text>
                    <rect
                      x={G_TRACK_X}
                      y={satY}
                      width={G_TRACK_W}
                      height={18}
                      rx={5}
                      className={styles.gaugeTrack}
                    />
                    <rect
                      x={G_TRACK_X + 1}
                      y={satY + 2}
                      width={Math.max(2, satFillFrac * (G_TRACK_W - 2))}
                      height={14}
                      rx={4}
                      className={
                        activeRow.saturated
                          ? styles.gaugeFillDanger
                          : activeRow.rawSatRatio > 0.75
                            ? styles.gaugeFillWarn
                            : styles.gaugeFillOk
                      }
                    />
                    <line
                      x1={satOneX}
                      y1={satY - 4}
                      x2={satOneX}
                      y2={satY + 22}
                      className={styles.gaugeSatThreshold}
                    />
                    <text
                      x={satOneX}
                      y={satY + 32}
                      textAnchor="middle"
                      className={styles.axisLabel}>
                      1.0×
                    </text>
                    <text
                      x={G_VAL_X}
                      y={satY + 12.5}
                      textAnchor="end"
                      className={styles.gaugeValue}>
                      {fmtNum(activeRow.rawSatRatio, 2)}× [
                      {activeRow.saturated ? t.satActiveTag : t.satOkTag}]
                    </text>
                  </g>
                </svg>

                <div className={styles.canvasFooter}>
                  <div className={styles.legendRow}>
                    <span>
                      <i className={styles.swatchPrefTick} />
                      {t.legendJointPref}
                    </span>
                    <span>
                      <i className={`${styles.swatchBox} ${styles.swatchDangerBand}`} />
                      {t.legendJointDanger}
                    </span>
                    <span>{t.legendSatLine}</span>
                  </div>
                  <p className={styles.inspectMeta}>
                    {fillTpl(t.jointsFootnoteFmt, {
                      vx: fmtSigned(activeRow.xiCmd[0], 2),
                      vy: fmtSigned(activeRow.xiCmd[1], 2),
                      wz: fmtSigned(activeRow.xiCmd[2], 2),
                      dq1: fmtSigned(activeRow.xiCmd[3], 2),
                      dq2: fmtSigned(activeRow.xiCmd[4], 2),
                      dq3: fmtSigned(activeRow.xiCmd[5], 2),
                      sat: activeRollout.saturationSteps,
                      tot: activeRollout.totalSteps,
                    })}
                  </p>
                </div>
              </div>
            </div>

            {/* SVG #3: Dual-Axis Time Series */}
            <div className={styles.chartBlock}>
              <div className={styles.chartHeader}>
                <h4 className={styles.panelTitle}>
                  <Activity size={15} aria-hidden="true" />
                  {t.curveTitle}
                </h4>
                <div className={styles.chartTools} role="group" aria-label={t.curveTitle}>
                  <button
                    type="button"
                    className={styles.chipBtn}
                    aria-pressed={rightMetric === 'sigma'}
                    onClick={() => setRightMetric('sigma')}>
                    {t.curveMetricSigma}
                  </button>
                  <button
                    type="button"
                    className={styles.chipBtn}
                    aria-pressed={rightMetric === 'manip'}
                    onClick={() => setRightMetric('manip')}>
                    {t.curveMetricManip}
                  </button>
                </div>
              </div>

              <div className={styles.svgFrame}>
                <svg
                  role="group"
                  aria-label={t.curveAriaLabel}
                  viewBox={`0 0 ${C_W} ${C_H}`}
                  className={`${styles.sceneSvg} ${styles.clickableSvg}`}
                  onClick={handleCurveClick}>
                  <rect
                    x={C_PAD_L}
                    y={C_PAD_T}
                    width={plotW}
                    height={plotH}
                    className={styles.plotBg}
                  />

                  {/* Horizontal grid lines & dual Y ticks */}
                  {[0, 0.25, 0.5, 0.75, 1.0].map(frac => {
                    const y = C_PAD_T + plotH * (1 - frac);
                    return (
                      <g key={frac}>
                        <line
                          x1={C_PAD_L}
                          y1={y}
                          x2={C_PAD_L + plotW}
                          y2={y}
                          className={styles.gridLine}
                        />
                        <text
                          x={C_PAD_L - 6}
                          y={y + 3}
                          textAnchor="end"
                          className={styles.axisLabel}>
                          {(posMax * frac).toFixed(2)}
                        </text>
                        <text
                          x={C_PAD_L + plotW + 6}
                          y={y + 3}
                          textAnchor="start"
                          className={styles.axisLabel}>
                          {(rightMax * frac).toFixed(2)}
                        </text>
                      </g>
                    );
                  })}

                  {/* X time ticks */}
                  {[0, 0.25, 0.5, 0.75, 1.0].map(frac => {
                    const stepTick = Math.round(frac * maxStep);
                    const x = cxStep(stepTick);
                    const tSec = stepTick * params.dtS;
                    return (
                      <g key={frac}>
                        <line
                          x1={x}
                          y1={C_PAD_T}
                          x2={x}
                          y2={C_PAD_T + plotH}
                          className={styles.gridLine}
                        />
                        <text
                          x={x}
                          y={C_PAD_T + plotH + 15}
                          textAnchor="middle"
                          className={styles.axisLabel}>
                          {tSec.toFixed(1)}s
                        </text>
                      </g>
                    );
                  })}

                  {/* Vertical damping activation intervals where sigma_min < sigma_thr */}
                  {dampSegments.map(([s0, s1], idx) => {
                    const x0 = cxStep(s0);
                    const x1 = cxStep(s1);
                    return (
                      <rect
                        key={idx}
                        x={x0}
                        y={C_PAD_T}
                        width={Math.max(3, x1 - x0)}
                        height={plotH}
                        className={styles.dampZoneCol}
                      />
                    );
                  })}

                  {/* Horizontal sigma_thr band when right axis shows sigma_min */}
                  {rightMetric === 'sigma' && (
                    <>
                      <rect
                        x={C_PAD_L}
                        y={cyRight(params.sigmaThreshold)}
                        width={plotW}
                        height={Math.max(0, C_PAD_T + plotH - cyRight(params.sigmaThreshold))}
                        className={styles.dampZoneBand}
                      />
                      <line
                        x1={C_PAD_L}
                        y1={cyRight(params.sigmaThreshold)}
                        x2={C_PAD_L + plotW}
                        y2={cyRight(params.sigmaThreshold)}
                        className={styles.sigmaThrLine}
                      />
                    </>
                  )}

                  {/* Convergence threshold line (0.005 m) */}
                  <line
                    x1={C_PAD_L}
                    y1={cyErr(0.005)}
                    x2={C_PAD_L + plotW}
                    y2={cyErr(0.005)}
                    className={styles.tolLine}
                  />

                  {/* Curves */}
                  <polyline points={errPolyline} className={styles.curvePosErr} />
                  <polyline
                    points={rightPolyline}
                    className={rightMetric === 'sigma' ? styles.curveSigma : styles.curveManip}
                  />

                  {/* Playhead vertical cursor */}
                  <line
                    x1={cxStep(safeStepIdx)}
                    y1={C_PAD_T}
                    x2={cxStep(safeStepIdx)}
                    y2={C_PAD_T + plotH}
                    className={styles.playheadLine}
                  />
                  <circle
                    cx={cxStep(safeStepIdx)}
                    cy={cyErr(activeRow.posErrM)}
                    r={4.5}
                    className={styles.cursorDotErr}
                  />
                  <circle
                    cx={cxStep(safeStepIdx)}
                    cy={cyRight(
                      rightMetric === 'sigma' ? activeRow.sigmaMinRaw : activeRow.wRaw,
                    )}
                    r={4.5}
                    className={
                      rightMetric === 'sigma' ? styles.cursorDotRight : styles.cursorDotManip
                    }
                  />

                  {/* Pure math axis titles (overflow-safe across ZH/EN/IT) */}
                  <text x={C_PAD_L} y={15} textAnchor="start" className={styles.axisTitleLeft}>
                    pos_err (m)
                  </text>
                  <text
                    x={C_PAD_L + plotW}
                    y={15}
                    textAnchor="end"
                    className={
                      rightMetric === 'sigma' ? styles.axisTitleRight : styles.axisTitleRightManip
                    }>
                    {rightMetric === 'sigma' ? 'σ_min' : 'w_raw'}
                  </text>
                  <text
                    x={C_PAD_L + plotW}
                    y={C_H - 6}
                    textAnchor="end"
                    className={styles.axisLabel}>
                    t (s)
                  </text>

                  <rect
                    x={C_PAD_L}
                    y={C_PAD_T}
                    width={plotW}
                    height={plotH}
                    className={styles.axisBorder}
                  />
                </svg>

                <div className={styles.canvasFooter}>
                  <div className={styles.legendRow}>
                    <span>
                      <i className={`${styles.swatchLine} ${styles.swatchPosErr}`} />
                      {t.legendPosErr}
                    </span>
                    <span>
                      <i className={`${styles.swatchLine} ${styles.swatchTolLine}`} />
                      {t.legendTolLine}
                    </span>
                    <span>
                      <i
                        className={`${styles.swatchLine} ${
                          rightMetric === 'sigma' ? styles.swatchSigma : styles.swatchManip
                        }`}
                      />
                      {rightMetric === 'sigma' ? t.legendRightSigma : t.legendRightManip}
                    </span>
                    <span>
                      <i className={`${styles.swatchBox} ${styles.swatchDampZone}`} />
                      {t.legendDampZone}
                    </span>
                  </div>
                  <p className={styles.inspectMeta}>
                    {fillTpl(t.curveFootnoteFmt, {
                      step: safeStepIdx,
                      pos: fmtNum(activeRow.posErrM, 5),
                      ori: fmtNum(activeRow.oriErrRad, 5),
                      sig: fmtNum(activeRow.sigmaMinRaw, 5),
                      wraw: fmtNum(activeRow.wRaw, 5),
                      lam: fmtNum(activeRow.damping, 4),
                    })}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom 4 Real-Time KPI Cards */}
        <div className={styles.metricsGrid}>
          <div className={styles.metricCard}>
            <span className={styles.metricCardLabel}>{t.kpiErrTitle}</span>
            <span className={`${styles.metricCardValue} ${errToneCls}`}>
              {fillTpl(t.metersFmt, {val: fmtNum(activeRow.posErrM, 4)})}
            </span>
            <span className={styles.metricCardSub}>
              {fillTpl(t.kpiErrSubFmt, {
                fpos: fmtNum(finalPosErrCheck, 5),
                ori: fmtNum(activeRow.oriErrRad, 4),
                cstep:
                  activeRollout.convergeStep !== null
                    ? String(activeRollout.convergeStep)
                    : t.notConvergedDash,
              })}
            </span>
          </div>

          <div className={styles.metricCard}>
            <span className={styles.metricCardLabel}>{t.kpiSingTitle}</span>
            <span className={`${styles.metricCardValue} ${sigToneCls}`}>
              {fmtNum(activeRow.sigmaMinRaw, 4)} / {fmtNum(activeRow.wRaw, 4)}
            </span>
            <span className={styles.metricCardSub}>
              {fillTpl(t.kpiSingSubFmt, {
                wsc: fmtNum(activeRow.wScaled, 4),
                cond: fmtSci(activeRow.condRaw, 2),
              })}
            </span>
          </div>

          <div className={styles.metricCard}>
            <span className={styles.metricCardLabel}>{t.kpiDampTitle}</span>
            <span className={styles.metricCardValue}>
              {fmtNum(activeRow.damping, 4)} / {fmtSci(activeRow.nullspaceLeakNorm, 2)}
            </span>
            <span className={styles.metricCardSub}>
              {fillTpl(t.kpiDampSubFmt, {
                pgain: fmtNum(activeRollout.peakGainRatio, 2),
                mleak: fmtSci(activeRollout.maxNullspaceLeakNorm, 2),
              })}
            </span>
          </div>

          <div className={styles.metricCard}>
            <span className={styles.metricCardLabel}>{t.kpiMarginTitle}</span>
            <span className={`${styles.metricCardValue} ${marginToneCls}`}>
              {fillTpl(t.pctFmt, {val: fmtNum(activeRow.limitMarginMin * 100, 1)})}
            </span>
            <span className={styles.metricCardSub}>
              {fillTpl(t.kpiMarginSubFmt, {
                h: fmtNum(activeRow.hLimit, 5),
                travel: fmtNum(activeRollout.baseTravelM, 4),
              })}
            </span>
          </div>
        </div>

        {/* Dynamic Four-Preset Reference Comparison Table (zero hardcoded literals) */}
        <section className={styles.tableSection} aria-labelledby={`${baseId}-ref-table`}>
          <h4 className={styles.panelTitle} id={`${baseId}-ref-table`}>
            {t.tableTitle}
          </h4>

          <div className={styles.tableScroll}>
            <table className={styles.compTable}>
              <thead>
                <tr>
                  <th>{t.tableColExp}</th>
                  <th>{t.tableColMode}</th>
                  <th>{t.tableColConv}</th>
                  <th>{t.tableColPosErr}</th>
                  <th>{t.tableColWRaw}</th>
                  <th>{t.tableColMargin}</th>
                  <th>{t.tableColGain}</th>
                  <th>{t.tableColLeak}</th>
                  <th>{t.tableColTravel}</th>
                </tr>
              </thead>
              <tbody>
                {referencePresets.rows.map(item => {
                  const r = item.rollout;
                  const isActive =
                    params.experiment === item.experiment && params.variant === item.variant;
                  return (
                    <tr
                      key={item.id}
                      className={isActive ? styles.compRowActive : undefined}
                      onClick={() => selectPreset(item.experiment, item.variant)}>
                      <td>
                        <button
                          type="button"
                          className={styles.compCtrlBtn}
                          onClick={e => {
                            e.stopPropagation();
                            selectPreset(item.experiment, item.variant);
                          }}>
                          <span>
                            {item.experiment} · {item.variant}
                          </span>
                          {isActive && <span className={styles.activeTag}>{t.tableActiveTag}</span>}
                        </button>
                      </td>
                      <td>{r.baseEnabled ? '6-DoF' : '3-DoF'}</td>
                      <td>
                        <span
                          className={`${styles.statusCellPill} ${
                            r.converged ? styles.badgeSuccess : styles.badgeWarn
                          }`}>
                          {r.converged && r.convergeStep !== null
                            ? fillTpl(t.tableConvYesFmt, {step: r.convergeStep})
                            : t.tableConvNo}
                        </span>
                      </td>
                      <td>{fmtNum(r.finalPosErrM, 6)}</td>
                      <td>{fmtNum(r.finalWRaw, 6)}</td>
                      <td>
                        {fillTpl(t.pctFmt, {val: fmtNum(r.finalLimitMarginMin * 100, 1)})}
                      </td>
                      <td>{fillTpl(t.timesFmt, {val: fmtNum(r.peakGainRatio, 2)})}</td>
                      <td>{fmtSci(r.maxNullspaceLeakNorm, 2)}</td>
                      <td>{fmtNum(r.baseTravelM, 4)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className={styles.orthNote}>
            {fillTpl(t.tableOrthSummaryFmt, {
              l0: fmtSci(
                referencePresets.jointLimitNullspace.oneStepOrthogonality.lambda0LeakNorm,
                2,
              ),
              l15: fmtNum(
                referencePresets.jointLimitNullspace.oneStepOrthogonality.damped015LeakNorm,
                6,
              ),
              l15a: fmtNum(
                referencePresets.jointLimitNullspace.oneStepOrthogonality
                  .damped015AttenuatedLeakNorm,
                6,
              ),
              wcol: fmtSci(referencePresets.singularityDamping.exactCollinearCheck.wRaw, 2),
            })}
          </p>
        </section>
      </div>
    </figure>
  );
}
