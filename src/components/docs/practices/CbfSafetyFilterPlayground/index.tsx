import React, {useEffect, useId, useMemo, useRef, useState} from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Compass,
  Crosshair,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Sliders,
} from 'lucide-react';
import {cbfSafetyFilterPlaygroundText} from './messages';
import {
  ALPHA_SWEEP_VALUES,
  CBFPointMassSimulator,
  INVALID_ACK_SAMPLES,
  LIMITED_ACTUATOR,
  PRESET_ORDER,
  TIGHT_BOX,
  computeControlSpaceSnapshot,
  computeReferenceTables,
  createPresetParams,
  createSimConfig,
  evaluatePlaygroundRollout,
  type InfeasibleSubcase,
  type PlaygroundParams,
  type PresetId,
  type SimTick,
  type Vec2,
} from './simulation';
import styles from './styles.module.css';

// SVG #1: 2D workspace canvas
const WS_W = 640;
const WS_H = 340;
const WS_PAD_L = 48;
const WS_PAD_R = 24;
const WS_PAD_T = 26;
const WS_PAD_B = 46;

// SVG #2: Time series h(x) and minimum clearance
const TS_W = 640;
const TS_H = 236;
const TS_PAD_L = 52;
const TS_PAD_R = 24;
const TS_PAD_T = 26;
const TS_PAD_B = 38;

// SVG #3: Control space (u_x, u_y) half-spaces & actuator box
const CS_W = 360;
const CS_H = 300;
const CS_PAD_L = 46;
const CS_PAD_R = 20;
const CS_PAD_T = 24;
const CS_PAD_B = 44;

const SWEEP_STROKES: readonly string[] = [
  'var(--site-blue)',
  'var(--site-accent-green)',
  'var(--site-accent-amber)',
  'var(--site-muted)',
  'var(--site-alert-danger-border)',
];
const SWEEP_DASHES: readonly string[] = ['', '6 3', '3 2', '8 2 2 2', '2 2'];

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
    w += code > 0x2e7f ? 9.8 : 5.8;
  }
  return Math.max(44, Math.ceil(w + 16));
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

/** Deterministic vertical stagger ensuring zero bounding-box overlaps inside plot bounds. */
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
    let y = clamp(spec.rawY, minY + spec.h * 0.5 + 1, maxY - spec.h * 0.5 - 1);
    for (let attempt = 0; attempt < 10; attempt++) {
      const hit = placed.find(p => {
        const dx = Math.abs(x - p.x);
        const dy = Math.abs(y - p.y);
        return dx < (spec.w + p.w) * 0.5 + padGap && dy < (spec.h + p.h) * 0.5 + padGap;
      });
      if (!hit) break;
      const pushUp = hit.y - (hit.h + spec.h) * 0.5 - padGap;
      const pushDown = hit.y + (hit.h + spec.h) * 0.5 + padGap;
      if (pushUp >= minY + spec.h * 0.5 + 1) {
        y = pushUp;
      } else if (pushDown <= maxY - spec.h * 0.5 - 1) {
        y = pushDown;
      } else {
        y = clamp(pushDown, minY + spec.h * 0.5 + 1, maxY - spec.h * 0.5 - 1);
        break;
      }
    }
    placed.push({...spec, x, y});
  }
  return placed;
}

/** Intersect line aHat . u = bHat with axis-aligned square [lo, hi]^2, returning up to 2 points. */
function clipLineToSquare(aHat: Vec2, bHat: number, half: number): [Vec2, Vec2] | null {
  const pts: Vec2[] = [];
  const eps = 1e-9;
  const add = (x: number, y: number) => {
    if (x < -half - eps || x > half + eps || y < -half - eps || y > half + eps) return;
    if (pts.some(p => Math.hypot(p[0] - x, p[1] - y) < 1e-7)) return;
    pts.push([clamp(x, -half, half), clamp(y, -half, half)]);
  };
  const [ax, ay] = aHat;
  if (Math.abs(ay) > 1e-12) {
    add(-half, (bHat - ax * -half) / ay);
    add(half, (bHat - ax * half) / ay);
  }
  if (Math.abs(ax) > 1e-12) {
    add((bHat - ay * -half) / ax, -half);
    add((bHat - ay * half) / ax, half);
  }
  if (pts.length < 2) return null;
  return [pts[0], pts[1]];
}

type DrillMode = 'safe_infeasible' | 'oob';

type DrillEvent =
  | {readonly kind: 'ready'; readonly x: string}
  | {readonly kind: 'triggered'; readonly tick: number; readonly status: string; readonly reason: string}
  | {readonly kind: 'reject_invalid'; readonly val: string}
  | {readonly kind: 'reject_unsafe'; readonly h: string}
  | {readonly kind: 'reset_ok'};

interface DrillSnapshot {
  readonly status: string;
  readonly latched: boolean;
  readonly minH: number | null;
  readonly uCmd: Vec2;
  readonly events: readonly DrillEvent[];
}

function makeDrillSimulator(mode: DrillMode): CBFPointMassSimulator {
  const cfg = createSimConfig({
    dtS: 0.01,
    kpGain: 0.0,
    alpha: 2.0,
    goal: [0.0, 0.0],
    obstacles: [],
    box: TIGHT_BOX,
    actuator: LIMITED_ACTUATOR,
    drift: [0.6, 0.0],
    cbfEnabled: true,
    haltOnFailClosed: true,
  });
  const initX: Vec2 = mode === 'safe_infeasible' ? [0.95, 0.0] : [1.02, 0.0];
  return new CBFPointMassSimulator(cfg, initX);
}

function readDrillSnapshot(
  sim: CBFPointMassSimulator,
  events: readonly DrillEvent[],
): DrillSnapshot {
  const last = sim.history[sim.history.length - 1] ?? null;
  const minH = last
    ? last.minH
    : Math.min(
        sim.x[0] - sim.config.box.xMin,
        sim.config.box.xMax - sim.x[0],
        sim.x[1] - sim.config.box.yMin,
        sim.config.box.yMax - sim.x[1],
      );
  return {
    status: last ? last.status : 'READY',
    latched: sim.failClosedLatched,
    minH,
    uCmd: last ? last.uCmd : [0, 0],
    events,
  };
}

interface InspectNode {
  readonly tag: string;
  readonly tick: number;
  readonly tS: number;
  readonly h: number | null;
  readonly clr: number | null;
}

export default function CbfSafetyFilterPlayground(): React.JSX.Element {
  const t = cbfSafetyFilterPlaygroundText();
  const baseId = useId().replace(/:/g, '');
  const diagPanelId = `${baseId}-diag-panel`;

  const [preset, setPreset] = useState<PresetId>('single_cbf');
  const [params, setParams] = useState<PlaygroundParams>(() => createPresetParams('single_cbf'));
  const [tickIdx, setTickIdx] = useState<number>(0);
  const [playing, setPlaying] = useState<boolean>(false);
  const [inspectedNode, setInspectedNode] = useState<InspectNode | null>(null);
  const [diagOpen, setDiagOpen] = useState<boolean>(false);

  const [drillMode, setDrillMode] = useState<DrillMode>('safe_infeasible');
  const drillSimRef = useRef<CBFPointMassSimulator | null>(null);
  if (drillSimRef.current === null) {
    drillSimRef.current = makeDrillSimulator('safe_infeasible');
  }
  const [drill, setDrill] = useState<DrillSnapshot>(() =>
    readDrillSnapshot(drillSimRef.current!, [{kind: 'ready', x: '0.95'}]),
  );

  const rollout = useMemo(() => evaluatePlaygroundRollout(params), [params]);
  const refs = useMemo(() => computeReferenceTables(), []);

  const maxTickIdx = Math.max(0, rollout.history.length - 1);
  const safeTickIdx = clamp(tickIdx, 0, maxTickIdx);
  const activeTick: SimTick = rollout.history[safeTickIdx];

  useEffect(() => {
    // Land on an informative moment for each preset immediately upon switching.
    if (preset === 'single_cbf' || preset === 'alpha_sweep') {
      setTickIdx(Math.min(95, maxTickIdx));
    } else if (preset === 'unfiltered_collision') {
      setTickIdx(Math.min(72, maxTickIdx));
    } else if (preset === 'multi_obstacle_deadlock') {
      setTickIdx(Math.min(rollout.summary.deadlockFirstTick ?? 449, maxTickIdx));
    } else if (preset === 'infeasible_saturation') {
      setTickIdx(Math.min(rollout.summary.failClosedFirstTick ?? 55, maxTickIdx));
    } else {
      setTickIdx(0);
    }
    setInspectedNode(null);
  }, [preset, maxTickIdx, rollout.summary.deadlockFirstTick, rollout.summary.failClosedFirstTick]);

  useEffect(() => {
    if (!playing) return;
    if (maxTickIdx <= 0) {
      setPlaying(false);
      return;
    }
    const timer = window.setInterval(() => {
      setTickIdx(prev => {
        if (prev >= maxTickIdx) {
          setPlaying(false);
          return maxTickIdx;
        }
        return Math.min(maxTickIdx, prev + 2);
      });
    }, 30);
    return () => window.clearInterval(timer);
  }, [playing, maxTickIdx]);

  const handleSelectPreset = (next: PresetId) => {
    setPlaying(false);
    setPreset(next);
    setParams(createPresetParams(next));
    setInspectedNode(null);
  };

  const updateParam = <K extends keyof PlaygroundParams>(
    key: K,
    value: PlaygroundParams[K],
  ) => {
    setPlaying(false);
    setInspectedNode(null);
    setParams(prev => ({...prev, [key]: value}));
  };

  const handleTogglePlay = () => {
    if (rollout.staticProbe) return;
    if (!playing && safeTickIdx >= maxTickIdx) {
      setTickIdx(0);
    }
    setPlaying(prev => !prev);
  };

  const handleJumpTick = (nextTick: number, node?: InspectNode) => {
    setPlaying(false);
    setTickIdx(clamp(nextTick, 0, maxTickIdx));
    if (node) setInspectedNode(node);
  };

  // Strict boolean reset drill handlers
  const resetDrill = (nextMode: DrillMode) => {
    const nextSim = makeDrillSimulator(nextMode);
    drillSimRef.current = nextSim;
    setDrillMode(nextMode);
    setDrill(
      readDrillSnapshot(nextSim, [
        {kind: 'ready', x: nextMode === 'safe_infeasible' ? '0.95' : '1.02'},
      ]),
    );
  };

  const pushDrillEvent = (sim: CBFPointMassSimulator, ev: DrillEvent) => {
    setDrill(prev => readDrillSnapshot(sim, [ev, ...prev.events].slice(0, 5)));
  };

  const handleDrillTrigger = () => {
    const sim = drillSimRef.current!;
    const rec = sim.step();
    pushDrillEvent(sim, {
      kind: 'triggered',
      tick: rec.tick,
      status: rec.status,
      reason: rec.reason,
    });
  };

  const handleDrillInvalidAck = (label: string, value: unknown) => {
    const sim = drillSimRef.current!;
    const ok = sim.resetFailClosed(value);
    if (!ok) {
      pushDrillEvent(sim, {kind: 'reject_invalid', val: label});
    }
  };

  const handleDrillResetTrue = () => {
    const sim = drillSimRef.current!;
    const ok = sim.resetFailClosed(true);
    if (ok) {
      pushDrillEvent(sim, {kind: 'reset_ok'});
    } else {
      const snap = readDrillSnapshot(sim, []);
      pushDrillEvent(sim, {kind: 'reject_unsafe', h: fmt(snap.minH, 4)});
    }
  };

  const formatDrillEvent = (ev: DrillEvent): string => {
    switch (ev.kind) {
      case 'ready':
        return t.drillLogReady.replace('{x}', ev.x);
      case 'triggered':
        return t.drillLogTriggered
          .replace('{tick}', String(ev.tick))
          .replace('{status}', ev.status)
          .replace('{reason}', ev.reason);
      case 'reject_invalid':
        return t.drillLogRejectInvalid.replace('{val}', ev.val);
      case 'reject_unsafe':
        return t.drillLogRejectUnsafe.replace('{h}', ev.h);
      case 'reset_ok':
        return t.drillLogResetOk;
    }
  };

  // Active inspection state (closed-loop tick vs static Case A/B probe)
  const probe = rollout.staticProbe;
  const viewX: Vec2 = probe ? probe.x : activeTick.x;
  const viewUNom: Vec2 = probe ? probe.uNom : activeTick.uNom;
  const viewUCmd: Vec2 = probe ? probe.qp.uSafe : activeTick.uCmd;
  const viewStatus: string = probe ? probe.qp.status : activeTick.status;
  const viewActive: readonly string[] = probe ? probe.qp.activeConstraints : activeTick.activeConstraints;
  const viewMinH: number | null = probe ? probe.qp.minH : activeTick.minH;
  const viewKkt: number | null = probe ? probe.qp.kktResidual : activeTick.kktResidual;
  const viewIntNorm: number = probe ? probe.qp.interventionNorm : activeTick.interventionNorm;
  const viewLatched: boolean = probe ? !probe.qp.safeToExecute : activeTick.failClosedLatched;
  const viewSafeToExec: boolean = probe ? probe.qp.safeToExecute : activeTick.safeToExecute;

  const eulerOk = rollout.summary.eulerBoxConditionOk;
  const hasFailClosed = probe ? !probe.qp.safeToExecute : rollout.summary.failClosedLatched;
  const hasCollision = rollout.summary.collisionOccurred || (probe !== null && (probe.qp.minH ?? 0) < -1e-9);
  const hasDeadlock = !probe && rollout.summary.deadlockDetected;

  const isDanger = hasFailClosed || hasCollision || !eulerOk;
  const isWarn = !isDanger && hasDeadlock;

  const badgeLabel = hasFailClosed
    ? t.badgeFailClosed
    : hasCollision
      ? t.badgeCollision
      : !eulerOk
        ? t.badgeEulerWarn
        : hasDeadlock
          ? t.badgeDeadlock
          : viewStatus === 'SAFE_NOMINAL'
            ? t.badgeNominal
            : t.badgeFiltered;
  const badgeCls = isDanger
    ? styles.badgeDanger
    : isWarn
      ? styles.badgeWarn
      : viewStatus === 'SAFE_NOMINAL'
        ? styles.badgeSuccess
        : styles.badgeInfo;
  const bannerCls = isDanger
    ? styles.alertDanger
    : isWarn
      ? styles.alertWarn
      : styles.alertSuccess;

  const verdictTitle = hasFailClosed
    ? t.verdictFailClosedTitle
    : hasCollision
      ? t.verdictCollisionTitle
      : !eulerOk
        ? t.verdictEulerTitle
        : hasDeadlock
          ? t.verdictDeadlockTitle
          : t.verdictSafeTitle;

  const verdictBody = hasFailClosed
    ? t.verdictFailClosedBody.replace(
        '{reason}',
        probe ? probe.qp.reason : rollout.summary.failClosedReason,
      )
    : hasCollision
      ? t.verdictCollisionBody
          .replace('{h}', fmt(probe ? probe.qp.minH : rollout.summary.minH, 4))
          .replace('{clr}', fmt(rollout.summary.minObsClearanceM, 4))
      : !eulerOk
        ? t.verdictEulerBody.replace('{val}', rollout.summary.alphaDt.toFixed(3))
        : hasDeadlock
          ? t.verdictDeadlockBody
              .replace('{tick}', String(rollout.summary.deadlockFirstTick ?? '—'))
              .replace('{reason}', rollout.summary.deadlockReason)
              .replace('{x}', fmt(rollout.summary.finalX[0], 4))
              .replace('{y}', fmt(rollout.summary.finalX[1], 4))
              .replace('{h}', fmt(rollout.summary.minH, 4))
          : t.verdictSafeBody
              .replace('{h}', fmt(rollout.summary.minH, 4))
              .replace('{intTicks}', String(rollout.summary.interventionTicks))
              .replace(
                '{goalText}',
                rollout.summary.goalReached
                  ? t.goalReachedFmt.replace('{tick}', String(rollout.summary.goalReachedTick))
                  : t.goalNotReached,
              );

  // =========================================================================
  // SVG #1: 2D Workspace mapping (isotropic)
  // =========================================================================
  const box = rollout.config.box;
  const worldPadX = 0.14;
  const worldPadY = 0.12;
  const wMinX = box.xMin - worldPadX;
  const wMaxX = box.xMax + worldPadX;
  const wMinY = box.yMin - worldPadY;
  const wMaxY = box.yMax + worldPadY;
  const worldW = wMaxX - wMinX;
  const worldH = wMaxY - wMinY;
  const availW = WS_W - WS_PAD_L - WS_PAD_R;
  const availH = WS_H - WS_PAD_T - WS_PAD_B;
  const wsScale = Math.min(availW / worldW, availH / worldH);
  const drawnW = worldW * wsScale;
  const drawnH = worldH * wsScale;
  const wsOffsetX = WS_PAD_L + (availW - drawnW) * 0.5;
  const wsOffsetY = WS_PAD_T + (availH - drawnH) * 0.5;

  const wx = (x: number) => wsOffsetX + (x - wMinX) * wsScale;
  const wy = (y: number) => wsOffsetY + (wMaxY - y) * wsScale;
  const activeSet = new Set(viewActive);

  const fullTrajPts = rollout.history
    .map(row => `${wx(row.x[0]).toFixed(1)},${wy(row.x[1]).toFixed(1)}`)
    .join(' ');
  const activeTrajPts = rollout.history
    .slice(0, safeTickIdx + 1)
    .map(row => `${wx(row.x[0]).toFixed(1)},${wy(row.x[1]).toFixed(1)}`)
    .join(' ');

  // Vector display scale (1.0 m/s -> 0.42 m world arrow)
  const vecScaleM = 0.34;
  const rx = wx(viewX[0]);
  const ry = wy(viewX[1]);
  const unomEndX = wx(viewX[0] + vecScaleM * viewUNom[0]);
  const unomEndY = wy(viewX[1] + vecScaleM * viewUNom[1]);
  const usafeEndX = wx(viewX[0] + vecScaleM * viewUCmd[0]);
  const usafeEndY = wy(viewX[1] + vecScaleM * viewUCmd[1]);
  const driftEndX = wx(viewX[0] + vecScaleM * rollout.config.drift[0]);
  const driftEndY = wy(viewX[1] + vecScaleM * rollout.config.drift[1]);
  const showDrift = Math.hypot(rollout.config.drift[0], rollout.config.drift[1]) > 1e-6;
  const showUNomVec = Math.hypot(viewUNom[0], viewUNom[1]) > 1e-3;
  const showUSafeVec = Math.hypot(viewUCmd[0], viewUCmd[1]) > 1e-3;

  const wsPillsSpecs: PillSpec[] = [];
  if (params.preset !== 'infeasible_saturation') {
    wsPillsSpecs.push({
      id: 'start',
      label: t.chart1TagStart,
      rawX: wx(rollout.start[0]),
      rawY: wy(rollout.start[1]) + 22,
      w: estimateSvgPillWidth(t.chart1TagStart),
      h: 17,
      bgCls: styles.pillBgNeutral,
      textCls: styles.pillTextNeutral,
    });
    wsPillsSpecs.push({
      id: 'goal',
      label: t.chart1TagGoal,
      rawX: wx(rollout.config.goal[0]),
      rawY: wy(rollout.config.goal[1]) - 22,
      w: estimateSvgPillWidth(t.chart1TagGoal),
      h: 17,
      bgCls: styles.pillBgSuccess,
      textCls: styles.pillTextSuccess,
    });
  } else if (probe) {
    wsPillsSpecs.push({
      id: 'probe',
      label: t.chart1TagStaticProbe,
      rawX: wx(probe.x[0]),
      rawY: wy(probe.x[1]) - 24,
      w: estimateSvgPillWidth(t.chart1TagStaticProbe),
      h: 17,
      bgCls: styles.pillBgDanger,
      textCls: styles.pillTextDanger,
    });
  } else {
    wsPillsSpecs.push({
      id: 'start',
      label: t.chart1TagStart,
      rawX: wx(rollout.start[0]),
      rawY: wy(rollout.start[1]) + 22,
      w: estimateSvgPillWidth(t.chart1TagStart),
      h: 17,
      bgCls: styles.pillBgNeutral,
      textCls: styles.pillTextNeutral,
    });
  }
  if (hasDeadlock && !probe) {
    wsPillsSpecs.push({
      id: 'deadlock',
      label: t.chart1TagDeadlock,
      rawX: wx(rollout.summary.finalX[0]),
      rawY: wy(rollout.summary.finalX[1]) - 26,
      w: estimateSvgPillWidth(t.chart1TagDeadlock),
      h: 17,
      bgCls: styles.pillBgWarn,
      textCls: styles.pillTextWarn,
    });
  } else if (hasFailClosed && !probe) {
    wsPillsSpecs.push({
      id: 'failclosed',
      label: t.chart1TagFailClosed,
      rawX: wx(rollout.summary.finalX[0]),
      rawY: wy(rollout.summary.finalX[1]) - 26,
      w: estimateSvgPillWidth(t.chart1TagFailClosed),
      h: 17,
      bgCls: styles.pillBgDanger,
      textCls: styles.pillTextDanger,
    });
  }
  const wsPills = placePillsNonOverlapping(
    wsPillsSpecs,
    WS_PAD_L,
    WS_W - WS_PAD_R,
    WS_PAD_T,
    WS_H - WS_PAD_B,
  );

  const wsFootnote = t.chart1Footnote
    .replace('{t}', (probe ? 0 : activeTick.tS).toFixed(2))
    .replace('{tick}', probe ? 'probe' : String(activeTick.tick))
    .replace('{x}', viewX[0].toFixed(2))
    .replace('{y}', viewX[1].toFixed(2));

  const xTicksWs: number[] = [];
  for (let val = Math.ceil(box.xMin * 2) / 2; val <= box.xMax + 1e-6; val += 0.5) {
    xTicksWs.push(Number(val.toFixed(2)));
  }
  const yTicksWs: number[] = [];
  for (let val = Math.ceil(box.yMin * 2) / 2; val <= box.yMax + 1e-6; val += 0.5) {
    yTicksWs.push(Number(val.toFixed(2)));
  }

  // =========================================================================
  // SVG #2: Barrier h(x) and clearance time series
  // =========================================================================
  const tsPlotW = TS_W - TS_PAD_L - TS_PAD_R;
  const tsPlotH = TS_H - TS_PAD_T - TS_PAD_B;
  const allTSSeries: number[] = [0.0];
  if (params.preset === 'alpha_sweep') {
    for (const sc of rollout.sweepCurves) {
      for (const row of sc.history) {
        if (row.minH !== null) allTSSeries.push(row.minH);
      }
    }
  } else {
    for (const row of rollout.history) {
      if (row.minH !== null) allTSSeries.push(row.minH);
      if (row.minObsClearanceM !== null) allTSSeries.push(row.minObsClearanceM);
    }
  }
  const hMinRaw = Math.min(...allTSSeries);
  const hMaxRaw = Math.max(...allTSSeries);
  const hSpan = Math.max(0.15, hMaxRaw - hMinRaw);
  const hLo = hMinRaw - hSpan * 0.14;
  const hHi = hMaxRaw + hSpan * 0.16;
  const tsx = (idx: number) =>
    TS_PAD_L + (maxTickIdx === 0 ? 0 : clamp(idx / maxTickIdx, 0, 1)) * tsPlotW;
  const tsy = (val: number) =>
    TS_PAD_T + tsPlotH - clamp((val - hLo) / (hHi - hLo), 0, 1) * tsPlotH;

  const hLinePts = rollout.history
    .filter(r => r.minH !== null)
    .map(r => `${tsx(r.tick).toFixed(1)},${tsy(r.minH as number).toFixed(1)}`)
    .join(' ');
  const clrLinePts =
    params.preset !== 'alpha_sweep' && rollout.config.obstacles.length > 0
      ? rollout.history
          .filter(r => r.minObsClearanceM !== null)
          .map(r => `${tsx(r.tick).toFixed(1)},${tsy(r.minObsClearanceM as number).toFixed(1)}`)
          .join(' ')
      : '';

  const keyNodes: {
    readonly id: string;
    readonly tick: number;
    readonly yVal: number;
    readonly label: string;
    readonly markerCls: string;
    readonly bgCls: string;
    readonly textCls: string;
  }[] = [];
  if (rollout.summary.firstInterventionTick !== null) {
    const k = rollout.summary.firstInterventionTick;
    const row = rollout.history[clamp(k, 0, maxTickIdx)];
    keyNodes.push({
      id: 'first_int',
      tick: k,
      yVal: row.minH ?? 0,
      label: t.chart2TagFirstInt.replace('{t}', row.tS.toFixed(2)),
      markerCls: styles.markerInfo,
      bgCls: styles.pillBgInfo,
      textCls: styles.pillTextInfo,
    });
  }
  if (rollout.summary.deadlockFirstTick !== null) {
    const k = rollout.summary.deadlockFirstTick;
    const row = rollout.history[clamp(k, 0, maxTickIdx)];
    keyNodes.push({
      id: 'deadlock',
      tick: k,
      yVal: row.minH ?? 0,
      label: t.chart2TagDeadlock.replace('{tick}', String(k)),
      markerCls: styles.markerWarn,
      bgCls: styles.pillBgWarn,
      textCls: styles.pillTextWarn,
    });
  }
  if (rollout.summary.failClosedFirstTick !== null) {
    const k = rollout.summary.failClosedFirstTick;
    const row = rollout.history[clamp(k, 0, maxTickIdx)];
    keyNodes.push({
      id: 'fail_closed',
      tick: k,
      yVal: row.minH ?? 0,
      label: t.chart2TagFailClosed.replace('{tick}', String(k)),
      markerCls: styles.markerDanger,
      bgCls: styles.pillBgDanger,
      textCls: styles.pillTextDanger,
    });
  }

  const tsPills = placePillsNonOverlapping(
    keyNodes.map(n => ({
      id: n.id,
      label: n.label,
      rawX: tsx(n.tick),
      rawY: tsy(n.yVal) - 20,
      w: estimateSvgPillWidth(n.label),
      h: 17,
      bgCls: n.bgCls,
      textCls: n.textCls,
    })),
    TS_PAD_L,
    TS_W - TS_PAD_R,
    TS_PAD_T,
    TS_PAD_T + tsPlotH,
  );

  const tsYTicks = [0, 0.25, 0.5, 0.75, 1].map(f => Number((hLo + f * (hHi - hLo)).toFixed(2)));
  const tsXTicks = [0, 0.25, 0.5, 0.75, 1].map(f => Math.round(f * maxTickIdx));

  // =========================================================================
  // SVG #3: Control space (u_x, u_y) half-spaces & actuator box
  // =========================================================================
  const controlSnap = useMemo(
    () =>
      computeControlSpaceSnapshot(
        viewX,
        viewUNom,
        rollout.config,
        viewActive,
        viewKkt,
      ),
    [viewX, viewUNom, rollout.config, viewActive, viewKkt],
  );
  const csAvailW = CS_W - CS_PAD_L - CS_PAD_R;
  const csAvailH = CS_H - CS_PAD_T - CS_PAD_B;
  const csSize = Math.min(csAvailW, csAvailH);
  const csX0 = CS_PAD_L + (csAvailW - csSize) * 0.5;
  const csY0 = CS_PAD_T + (csAvailH - csSize) * 0.5;
  const uRange = controlSnap.plotHalfRange;
  const uxSvg = (u: number) => csX0 + ((u + uRange) / (2 * uRange)) * csSize;
  const uySvg = (u: number) => csY0 + ((uRange - u) / (2 * uRange)) * csSize;

  const feasiblePolyPts = controlSnap.feasiblePolygon
    .map(p => `${uxSvg(p[0]).toFixed(1)},${uySvg(p[1]).toFixed(1)}`)
    .join(' ');
  const polyEmpty = rollout.config.cbfEnabled && controlSnap.feasiblePolygon.length < 3;

  const csPillsSpecs: PillSpec[] = [
    {
      id: 'unom',
      label: t.chart3TagUnom,
      rawX: uxSvg(viewUNom[0]),
      rawY: uySvg(viewUNom[1]) - 18,
      w: estimateSvgPillWidth(t.chart3TagUnom),
      h: 17,
      bgCls: styles.pillBgWarn,
      textCls: styles.pillTextWarn,
    },
    {
      id: 'usafe',
      label: t.chart3TagUsafe,
      rawX: uxSvg(viewUCmd[0]),
      rawY: uySvg(viewUCmd[1]) + 18,
      w: estimateSvgPillWidth(t.chart3TagUsafe),
      h: 17,
      bgCls: viewSafeToExec ? styles.pillBgInfo : styles.pillBgDanger,
      textCls: viewSafeToExec ? styles.pillTextInfo : styles.pillTextDanger,
    },
  ];
  if (polyEmpty) {
    csPillsSpecs.push({
      id: 'empty',
      label: t.chart3TagEmpty,
      rawX: csX0 + csSize * 0.5,
      rawY: csY0 + 18,
      w: estimateSvgPillWidth(t.chart3TagEmpty),
      h: 17,
      bgCls: styles.pillBgDanger,
      textCls: styles.pillTextDanger,
    });
  }
  const csPills = placePillsNonOverlapping(
    csPillsSpecs,
    csX0,
    csX0 + csSize,
    csY0,
    csY0 + csSize,
  );
  const csFootnote = t.chart3Footnote
    .replace('{ux0}', viewUNom[0].toFixed(2))
    .replace('{uy0}', viewUNom[1].toFixed(2))
    .replace('{ux1}', viewUCmd[0].toFixed(2))
    .replace('{uy1}', viewUCmd[1].toFixed(2));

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
            {isDanger ? (
              <AlertOctagon size={15} aria-hidden="true" />
            ) : isWarn ? (
              <AlertTriangle size={15} aria-hidden="true" />
            ) : (
              <ShieldCheck size={15} aria-hidden="true" />
            )}
            {badgeLabel}
          </span>
        </div>
      </figcaption>

      <div className={styles.interactiveBody} data-markdown-exclude>
        {/* Presets */}
        <section className={styles.presetSection} aria-label={t.controlsRegionLabel}>
          <div className={styles.presetTopRow}>
            <span className={styles.sectionLabel}>{t.presetsLabel}</span>
            <button
              type="button"
              className={styles.actionBtn}
              onClick={() => handleSelectPreset(preset)}>
              <RotateCcw size={14} aria-hidden="true" />
              {t.resetPreset}
            </button>
          </div>
          <div className={styles.presetGrid} role="group" aria-label={t.presetsLabel}>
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

          {preset === 'infeasible_saturation' && (
            <div className={styles.segmentedRow} role="group" aria-label={t.subcaseLabel}>
              {(['closed_loop', 'case_a', 'case_b'] as readonly InfeasibleSubcase[]).map(sub => (
                <button
                  key={sub}
                  type="button"
                  className={styles.segBtn}
                  aria-pressed={params.infeasibleSubcase === sub}
                  onClick={() => updateParam('infeasibleSubcase', sub)}>
                  {t.subcases[sub]}
                </button>
              ))}
            </div>
          )}

          {/* Playback transport bar */}
          <div className={styles.transportBar}>
            <div className={styles.transportBtns}>
              <button
                type="button"
                className={`${styles.actionBtn} ${styles.actionPrimary}`}
                disabled={probe !== null}
                onClick={handleTogglePlay}>
                {playing ? (
                  <>
                    <Pause size={14} aria-hidden="true" />
                    {t.transportPause}
                  </>
                ) : (
                  <>
                    <Play size={14} aria-hidden="true" />
                    {t.transportPlay}
                  </>
                )}
              </button>
              <button
                type="button"
                className={styles.actionBtn}
                disabled={probe !== null || safeTickIdx <= 0}
                onClick={() => handleJumpTick(safeTickIdx - 1)}>
                <SkipBack size={14} aria-hidden="true" />
                {t.transportPrev}
              </button>
              <button
                type="button"
                className={styles.actionBtn}
                disabled={probe !== null || safeTickIdx >= maxTickIdx}
                onClick={() => handleJumpTick(safeTickIdx + 1)}>
                <SkipForward size={14} aria-hidden="true" />
                {t.transportNext}
              </button>
              <button
                type="button"
                className={styles.actionBtn}
                disabled={probe !== null || safeTickIdx >= maxTickIdx}
                onClick={() => handleJumpTick(safeTickIdx + 10)}>
                {t.transportSkip10}
              </button>
            </div>
            <div className={styles.scrubWrap}>
              <label htmlFor={`${baseId}-scrub`}>{t.transportScrubLabel}</label>
              <input
                id={`${baseId}-scrub`}
                type="range"
                min={0}
                max={maxTickIdx}
                step={1}
                disabled={probe !== null}
                value={safeTickIdx}
                onChange={e => handleJumpTick(Number(e.target.value))}
              />
              <span className={styles.scrubVal}>
                {probe ? 'probe' : `${safeTickIdx}/${maxTickIdx} (${activeTick.tS.toFixed(2)}s)`}
              </span>
            </div>
          </div>
        </section>

        {/* Main 2-column workspace */}
        <div className={styles.workspaceGrid}>
          {/* Left Controls */}
          <div className={styles.controlsCol}>
            <h4 className={styles.panelTitle}>
              <Sliders size={15} aria-hidden="true" />
              {t.paramsHeading}
            </h4>

            <div className={styles.toggleBlock}>
              <label className={styles.toggleRow} htmlFor={`${baseId}-cbf-en`}>
                <input
                  id={`${baseId}-cbf-en`}
                  type="checkbox"
                  checked={params.cbfEnabled}
                  onChange={e => updateParam('cbfEnabled', e.target.checked)}
                />
                <span>{t.cbfToggleLabel}</span>
              </label>
            </div>

            <div className={styles.sliderList}>
              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-alpha`}>{t.alphaLabel}</label>
                  <span
                    className={`${styles.sliderValue} ${!eulerOk ? styles.valDanger : ''}`}>
                    α = {params.alpha.toFixed(1)}
                  </span>
                </div>
                <input
                  id={`${baseId}-alpha`}
                  type="range"
                  min={0.5}
                  max={120}
                  step={0.5}
                  value={params.alpha}
                  onChange={e => updateParam('alpha', Number(e.target.value))}
                />
                <div className={styles.quickRow}>
                  {[0.5, 1.0, 2.0, 5.0, 10.0, 110.0].map(val => (
                    <button
                      key={val}
                      type="button"
                      className={`${styles.miniChipBtn} ${
                        Math.abs(params.alpha - val) < 0.01
                          ? val > 100
                            ? styles.miniChipBtnWarn
                            : styles.miniChipBtnActive
                          : ''
                      }`}
                      onClick={() => updateParam('alpha', val)}>
                      {val}
                    </button>
                  ))}
                </div>
                <div
                  className={`${styles.eulerStatusChip} ${
                    !eulerOk ? styles.eulerStatusChipBad : ''
                  }`}>
                  {(eulerOk ? t.alphaEulerOk : t.alphaEulerBad).replace(
                    '{val}',
                    rollout.summary.alphaDt.toFixed(3),
                  )}
                </div>
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-umax`}>{t.uMaxLabel}</label>
                  <span className={styles.sliderValue}>{params.uMax.toFixed(2)} m/s</span>
                </div>
                <input
                  id={`${baseId}-umax`}
                  type="range"
                  min={0.2}
                  max={2.0}
                  step={0.05}
                  value={params.uMax}
                  onChange={e => updateParam('uMax', Number(e.target.value))}
                />
              </div>

              {params.preset !== 'infeasible_saturation' && (
                <>
                  <div className={styles.sliderRow}>
                    <div className={styles.sliderHead}>
                      <label htmlFor={`${baseId}-obsx`}>{t.obsXLabel}</label>
                      <span className={styles.sliderValue}>{params.obsX.toFixed(2)} m</span>
                    </div>
                    <input
                      id={`${baseId}-obsx`}
                      type="range"
                      min={0.4}
                      max={1.3}
                      step={0.02}
                      value={params.obsX}
                      onChange={e => updateParam('obsX', Number(e.target.value))}
                    />
                  </div>

                  <div className={styles.sliderRow}>
                    <div className={styles.sliderHead}>
                      <label htmlFor={`${baseId}-obsy`}>
                        {params.preset === 'multi_obstacle_deadlock'
                          ? t.obsYDualLabel
                          : t.obsYSingleLabel}
                      </label>
                      <span className={styles.sliderValue}>{params.obsY.toFixed(2)} m</span>
                    </div>
                    <input
                      id={`${baseId}-obsy`}
                      type="range"
                      min={params.preset === 'multi_obstacle_deadlock' ? 0.22 : -0.4}
                      max={params.preset === 'multi_obstacle_deadlock' ? 0.56 : 0.4}
                      step={0.01}
                      value={params.obsY}
                      onChange={e => updateParam('obsY', Number(e.target.value))}
                    />
                  </div>

                  <div className={styles.sliderRow}>
                    <div className={styles.sliderHead}>
                      <label htmlFor={`${baseId}-obsr`}>{t.obsRadiusLabel}</label>
                      <span className={styles.sliderValue}>{params.obsRadius.toFixed(2)} m</span>
                    </div>
                    <input
                      id={`${baseId}-obsr`}
                      type="range"
                      min={0.12}
                      max={0.38}
                      step={0.01}
                      value={params.obsRadius}
                      onChange={e => updateParam('obsRadius', Number(e.target.value))}
                    />
                  </div>
                </>
              )}

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-dx`}>{t.driftXLabel}</label>
                  <span className={styles.sliderValue}>{params.driftX.toFixed(2)} m/s</span>
                </div>
                <input
                  id={`${baseId}-dx`}
                  type="range"
                  min={-0.8}
                  max={0.8}
                  step={0.05}
                  value={params.driftX}
                  onChange={e => updateParam('driftX', Number(e.target.value))}
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-dy`}>{t.driftYLabel}</label>
                  <span className={styles.sliderValue}>{params.driftY.toFixed(2)} m/s</span>
                </div>
                <input
                  id={`${baseId}-dy`}
                  type="range"
                  min={-0.6}
                  max={0.6}
                  step={0.05}
                  value={params.driftY}
                  onChange={e => updateParam('driftY', Number(e.target.value))}
                />
              </div>
            </div>

            {params.preset === 'multi_obstacle_deadlock' && (
              <div
                className={`${styles.toggleBlock} ${
                  params.symmetryBreakEnabled ? styles.toggleBlockWarn : ''
                }`}>
                <label className={styles.toggleRow} htmlFor={`${baseId}-symbreak`}>
                  <input
                    id={`${baseId}-symbreak`}
                    type="checkbox"
                    checked={params.symmetryBreakEnabled}
                    onChange={e => updateParam('symmetryBreakEnabled', e.target.checked)}
                  />
                  <span>{t.symBreakLabel}</span>
                </label>
                <p className={styles.fieldHint}>{t.symBreakHint}</p>
              </div>
            )}

            {/* Status banner inside left column for instant proximity */}
            <div className={`${styles.alertBanner} ${bannerCls}`} role="status">
              {isDanger ? (
                <AlertOctagon size={16} aria-hidden="true" />
              ) : isWarn ? (
                <AlertTriangle size={16} aria-hidden="true" />
              ) : (
                <ShieldCheck size={16} aria-hidden="true" />
              )}
              <div>
                <strong>{verdictTitle}</strong>
                <div>{verdictBody}</div>
              </div>
            </div>
          </div>

          {/* Right Viewport */}
          <div className={styles.viewportCol}>
            {rollout.symmetryBreakApplied && (
              <div className={`${styles.alertBanner} ${styles.alertWarn}`}>
                <Compass size={15} aria-hidden="true" />
                <span>{t.symBreakBadge}</span>
              </div>
            )}

            {/* KPI Strip */}
            <dl className={styles.kpiGrid}>
              <div className={styles.kpiCard}>
                <dt>{t.kpiStatusLabel}</dt>
                <dd className={isDanger ? styles.valDanger : isWarn ? styles.valWarn : styles.valSafe}>
                  {viewStatus}
                </dd>
                <span className={styles.kpiSub}>
                  {viewLatched ? t.kpiLatched : t.kpiUnlocked}
                </span>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiMinHLabel}</dt>
                <dd className={(rollout.summary.minH ?? 0) < -1e-9 ? styles.valDanger : ''}>
                  {fmt(viewMinH, 4)} / {fmt(rollout.summary.minH, 4)}
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiClearanceLabel}</dt>
                <dd className={(rollout.summary.minObsClearanceM ?? 0) < -1e-9 ? styles.valDanger : ''}>
                  {rollout.summary.minObsClearanceM !== null
                    ? `${fmt(rollout.summary.minObsClearanceM, 4)} m`
                    : '—'}
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiAlphaDtLabel}</dt>
                <dd className={!eulerOk ? styles.valDanger : styles.valSafe}>
                  {rollout.summary.alphaDt.toFixed(3)}
                </dd>
                <span className={styles.kpiSub}>
                  {eulerOk ? t.kpiEulerOk : t.kpiEulerWarn}
                </span>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiKktLabel}</dt>
                <dd>
                  {fmtSci(viewKkt)} / {fmt(viewIntNorm, 3)}
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiActiveLabel}</dt>
                <dd>{viewActive.length > 0 ? viewActive.join(', ') : t.kpiNone}</dd>
              </div>
            </dl>

            {/* SVG #1: 2D Workspace */}
            <div className={styles.chartBlock}>
              <div className={styles.chartHeader}>
                <h4 className={styles.panelTitle}>
                  <Compass size={15} aria-hidden="true" />
                  {t.chart1Heading}
                </h4>
                <span className={styles.tagPill}>{t.chart1Badge}</span>
              </div>
              <div className={styles.svgFrame}>
                <svg
                  className={styles.sceneSvg}
                  viewBox={`0 0 ${WS_W} ${WS_H}`}
                  role="img"
                  aria-label={t.chart1Aria}>
                  <defs>
                    <marker
                      id={`${baseId}-arr-unom`}
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="5.5"
                      markerHeight="5.5"
                      orient="auto-start-reverse">
                      <path d="M 0 1 L 10 5 L 0 9 z" className={styles.headUnom} />
                    </marker>
                    <marker
                      id={`${baseId}-arr-usafe`}
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="5.5"
                      markerHeight="5.5"
                      orient="auto-start-reverse">
                      <path d="M 0 1 L 10 5 L 0 9 z" className={styles.headUsafe} />
                    </marker>
                    <marker
                      id={`${baseId}-arr-drift`}
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="5.5"
                      markerHeight="5.5"
                      orient="auto-start-reverse">
                      <path d="M 0 1 L 10 5 L 0 9 z" className={styles.headDrift} />
                    </marker>
                  </defs>

                  {/* Plot backdrop */}
                  <rect
                    x={wx(box.xMin)}
                    y={wy(box.yMax)}
                    width={wx(box.xMax) - wx(box.xMin)}
                    height={wy(box.yMin) - wy(box.yMax)}
                    className={styles.wsBg}
                  />

                  {/* Grid */}
                  {xTicksWs.map(val => (
                    <g key={`gx-${val}`}>
                      <line
                        x1={wx(val)}
                        y1={wy(box.yMax)}
                        x2={wx(val)}
                        y2={wy(box.yMin)}
                        className={styles.gridLine}
                      />
                      <text
                        x={wx(val)}
                        y={WS_H - 28}
                        textAnchor="middle"
                        className={styles.axisLabel}>
                        {val.toFixed(1)}
                      </text>
                    </g>
                  ))}
                  {yTicksWs.map(val => (
                    <g key={`gy-${val}`}>
                      <line
                        x1={wx(box.xMin)}
                        y1={wy(val)}
                        x2={wx(box.xMax)}
                        y2={wy(val)}
                        className={styles.gridLine}
                      />
                      <text
                        x={WS_PAD_L - 8}
                        y={wy(val) + 3}
                        textAnchor="end"
                        className={styles.axisLabel}>
                        {val.toFixed(1)}
                      </text>
                    </g>
                  ))}

                  {/* Four workspace walls (highlighted when active) */}
                  <line
                    x1={wx(box.xMin)}
                    y1={wy(box.yMin)}
                    x2={wx(box.xMin)}
                    y2={wy(box.yMax)}
                    className={activeSet.has('box_x_min') ? styles.boxWallActive : styles.boxWall}
                  />
                  <line
                    x1={wx(box.xMax)}
                    y1={wy(box.yMin)}
                    x2={wx(box.xMax)}
                    y2={wy(box.yMax)}
                    className={activeSet.has('box_x_max') ? styles.boxWallActive : styles.boxWall}
                  />
                  <line
                    x1={wx(box.xMin)}
                    y1={wy(box.yMin)}
                    x2={wx(box.xMax)}
                    y2={wy(box.yMin)}
                    className={activeSet.has('box_y_min') ? styles.boxWallActive : styles.boxWall}
                  />
                  <line
                    x1={wx(box.xMin)}
                    y1={wy(box.yMax)}
                    x2={wx(box.xMax)}
                    y2={wy(box.yMax)}
                    className={activeSet.has('box_y_max') ? styles.boxWallActive : styles.boxWall}
                  />

                  {/* Obstacles (inflated R+m and core R) */}
                  {rollout.config.obstacles.map(obs => {
                    const isAct = activeSet.has(obs.name);
                    return (
                      <g key={obs.name}>
                        <circle
                          cx={wx(obs.center[0])}
                          cy={wy(obs.center[1])}
                          r={obs.effectiveRadiusM * wsScale}
                          className={isAct ? styles.obsInflatedActive : styles.obsInflated}
                        />
                        <circle
                          cx={wx(obs.center[0])}
                          cy={wy(obs.center[1])}
                          r={obs.radiusM * wsScale}
                          className={isAct ? styles.obsCoreActive : styles.obsCore}
                        />
                      </g>
                    );
                  })}

                  {/* Alpha sweep trajectory overlays */}
                  {params.preset === 'alpha_sweep' &&
                    rollout.sweepCurves.map((sc, i) => (
                      <polyline
                        key={`sw-traj-${sc.alpha}`}
                        points={sc.history
                          .map(r => `${wx(r.x[0]).toFixed(1)},${wy(r.x[1]).toFixed(1)}`)
                          .join(' ')}
                        className={styles.trajSweepFaint}
                        stroke={SWEEP_STROKES[i % SWEEP_STROKES.length]}
                        strokeDasharray={SWEEP_DASHES[i % SWEEP_DASHES.length]}
                        strokeOpacity={0.78}
                      />
                    ))}

                  {/* Main trajectory preview & active trace */}
                  {!probe && (
                    <>
                      <polyline points={fullTrajPts} className={styles.trajPreview} />
                      <polyline
                        points={activeTrajPts}
                        className={hasCollision ? styles.trajDanger : styles.trajActive}
                      />
                    </>
                  )}

                  {/* Start & Goal markers */}
                  <circle cx={wx(rollout.start[0])} cy={wy(rollout.start[1])} r={4.5} className={styles.startDot} />
                  {params.preset !== 'infeasible_saturation' && (
                    <g>
                      <circle
                        cx={wx(rollout.config.goal[0])}
                        cy={wy(rollout.config.goal[1])}
                        r={rollout.config.goalTolM * wsScale}
                        className={styles.goalRing}
                      />
                      <circle
                        cx={wx(rollout.config.goal[0])}
                        cy={wy(rollout.config.goal[1])}
                        r={4.8}
                        className={styles.goalDot}
                      />
                    </g>
                  )}

                  {/* Drift / u_nom / u_safe vector arrows */}
                  {showDrift && (
                    <line
                      x1={rx}
                      y1={ry}
                      x2={driftEndX}
                      y2={driftEndY}
                      className={styles.vecDrift}
                      markerEnd={`url(#${baseId}-arr-drift)`}
                    />
                  )}
                  {showUNomVec && (
                    <line
                      x1={rx}
                      y1={ry}
                      x2={unomEndX}
                      y2={unomEndY}
                      className={styles.vecUnom}
                      markerEnd={`url(#${baseId}-arr-unom)`}
                    />
                  )}
                  {showUSafeVec && (
                    <line
                      x1={rx}
                      y1={ry}
                      x2={usafeEndX}
                      y2={usafeEndY}
                      className={styles.vecUsafe}
                      markerEnd={`url(#${baseId}-arr-usafe)`}
                    />
                  )}

                  {/* Current point-mass dot */}
                  <circle
                    cx={rx}
                    cy={ry}
                    r={6.5}
                    className={
                      !viewSafeToExec || hasCollision
                        ? styles.robotDotDanger
                        : hasDeadlock
                          ? styles.robotDotWarn
                          : styles.robotDot
                    }
                  />

                  {/* Dynamic non-overlapping pills */}
                  {wsPills.map(p => (
                    <g key={p.id}>
                      <rect
                        x={p.x - p.w * 0.5}
                        y={p.y - p.h * 0.5}
                        width={p.w}
                        height={p.h}
                        rx={8.5}
                        className={p.bgCls}
                      />
                      <text
                        x={p.x}
                        y={p.y + 3}
                        textAnchor="middle"
                        className={p.textCls}>
                        {p.label}
                      </text>
                    </g>
                  ))}

                  {/* Right-aligned footnote strictly inside canvas bounds */}
                  <text
                    x={WS_W - WS_PAD_R}
                    y={WS_H - 9}
                    textAnchor="end"
                    className={styles.axisLabel}>
                    {wsFootnote}
                  </text>
                </svg>
              </div>
              <div className={styles.legendRow}>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchObs}`} />
                  {t.chart1LegendSafeSet}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchActive}`} />
                  {t.chart1LegendActive}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchLineTraj}`} />
                  {t.chart1LegendTraj}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchLineUnom}`} />
                  {t.chart1LegendUnom}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchLineUsafe}`} />
                  {t.chart1LegendUsafe}
                </span>
                {showDrift && (
                  <span>
                    <i className={`${styles.swatch} ${styles.swatchLineDrift}`} />
                    {t.chart1LegendDrift}
                  </span>
                )}
              </div>
            </div>

            {/* SVG #2: Time series h(x) and minimum clearance */}
            <div className={styles.chartBlock}>
              <div className={styles.chartHeader}>
                <h4 className={styles.panelTitle}>
                  <Activity size={15} aria-hidden="true" />
                  {t.chart2Heading}
                </h4>
                <span className={styles.tagPill}>{t.chart2Badge}</span>
              </div>
              <div className={styles.svgFrame}>
                <svg
                  className={styles.sceneSvg}
                  viewBox={`0 0 ${TS_W} ${TS_H}`}
                  role="group"
                  aria-label={t.chart2Aria}>
                  {/* Grid lines */}
                  {tsYTicks.map(val => (
                    <g key={`ty-${val}`}>
                      <line
                        x1={TS_PAD_L}
                        y1={tsy(val)}
                        x2={TS_W - TS_PAD_R}
                        y2={tsy(val)}
                        className={styles.gridLine}
                      />
                      <text
                        x={TS_PAD_L - 8}
                        y={tsy(val) + 3}
                        textAnchor="end"
                        className={styles.axisLabel}>
                        {val.toFixed(2)}
                      </text>
                    </g>
                  ))}
                  {tsXTicks.map(val => (
                    <g key={`tx-${val}`}>
                      <line
                        x1={tsx(val)}
                        y1={TS_PAD_T}
                        x2={tsx(val)}
                        y2={TS_PAD_T + tsPlotH}
                        className={styles.gridLine}
                      />
                      <text
                        x={tsx(val)}
                        y={TS_H - 12}
                        textAnchor="middle"
                        className={styles.axisLabel}>
                        {val}
                      </text>
                    </g>
                  ))}

                  {/* Axes */}
                  <line
                    x1={TS_PAD_L}
                    y1={TS_PAD_T}
                    x2={TS_PAD_L}
                    y2={TS_PAD_T + tsPlotH}
                    className={styles.axisLine}
                  />
                  <line
                    x1={TS_PAD_L}
                    y1={TS_PAD_T + tsPlotH}
                    x2={TS_W - TS_PAD_R}
                    y2={TS_PAD_T + tsPlotH}
                    className={styles.axisLine}
                  />

                  {/* h = 0 safety boundary line */}
                  <line
                    x1={TS_PAD_L}
                    y1={tsy(0)}
                    x2={TS_W - TS_PAD_R}
                    y2={tsy(0)}
                    className={styles.limitLine}
                  />

                  {/* Active replay cursor */}
                  {!probe && (
                    <line
                      x1={tsx(safeTickIdx)}
                      y1={TS_PAD_T}
                      x2={tsx(safeTickIdx)}
                      y2={TS_PAD_T + tsPlotH}
                      className={styles.cursorLine}
                    />
                  )}

                  {/* Curves */}
                  {params.preset === 'alpha_sweep' ? (
                    rollout.sweepCurves.map((sc, i) => (
                      <polyline
                        key={`sw-h-${sc.alpha}`}
                        points={sc.history
                          .filter(r => r.minH !== null)
                          .map(r => `${tsx(r.tick).toFixed(1)},${tsy(r.minH as number).toFixed(1)}`)
                          .join(' ')}
                        className={styles.trajSweepFaint}
                        stroke={SWEEP_STROKES[i % SWEEP_STROKES.length]}
                        strokeDasharray={SWEEP_DASHES[i % SWEEP_DASHES.length]}
                      />
                    ))
                  ) : (
                    <>
                      {clrLinePts && <polyline points={clrLinePts} className={styles.curveClr} />}
                      <polyline
                        points={hLinePts}
                        className={hasCollision ? styles.curveHDanger : styles.curveH}
                      />
                    </>
                  )}

                  {/* Non-overlapping pills */}
                  {tsPills.map(p => (
                    <g key={p.id}>
                      <rect
                        x={p.x - p.w * 0.5}
                        y={p.y - p.h * 0.5}
                        width={p.w}
                        height={p.h}
                        rx={8.5}
                        className={p.bgCls}
                      />
                      <text x={p.x} y={p.y + 3} textAnchor="middle" className={p.textCls}>
                        {p.label}
                      </text>
                    </g>
                  ))}

                  {/* Interactive focusable key-point markers */}
                  {keyNodes.map(n => {
                    const row = rollout.history[clamp(n.tick, 0, maxTickIdx)];
                    const nodeInfo: InspectNode = {
                      tag: n.label,
                      tick: n.tick,
                      tS: row.tS,
                      h: row.minH,
                      clr: row.minObsClearanceM,
                    };
                    return (
                      <g
                        key={`mk-${n.id}`}
                        className={styles.markerHit}
                        role="button"
                        tabIndex={0}
                        aria-label={n.label}
                        onClick={() => handleJumpTick(n.tick, nodeInfo)}
                        onFocus={() => setInspectedNode(nodeInfo)}
                        onKeyDown={e => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleJumpTick(n.tick, nodeInfo);
                          }
                        }}>
                        <circle
                          cx={tsx(n.tick)}
                          cy={tsy(n.yVal)}
                          r={9.5}
                          className={styles.markerFocus}
                        />
                        <circle
                          cx={tsx(n.tick)}
                          cy={tsy(n.yVal)}
                          r={5}
                          className={n.markerCls}
                        />
                      </g>
                    );
                  })}
                </svg>
              </div>
              <div className={styles.legendRow}>
                {params.preset === 'alpha_sweep' ? (
                  ALPHA_SWEEP_VALUES.map((alp, i) => (
                    <span key={`sw-leg-${alp}`}>
                      <i
                        className={styles.swatch}
                        style={{
                          height: 3,
                          background: SWEEP_STROKES[i % SWEEP_STROKES.length],
                        }}
                      />
                      α = {alp.toFixed(1)}
                    </span>
                  ))
                ) : (
                  <>
                    <span>
                      <i className={`${styles.swatch} ${styles.swatchLineTraj}`} />
                      {t.chart2LegendMinH}
                    </span>
                    {clrLinePts && (
                      <span>
                        <i className={`${styles.swatch} ${styles.swatchLineClr}`} />
                        {t.chart2LegendClr}
                      </span>
                    )}
                  </>
                )}
                <span>
                  <i className={`${styles.swatch} ${styles.swatchLineZero}`} />
                  {t.chart2LegendZero}
                </span>
              </div>
              <p className={styles.inspectMeta}>
                {inspectedNode
                  ? t.chart2InspectFmt
                      .replace('{tag}', inspectedNode.tag)
                      .replace('{tick}', String(inspectedNode.tick))
                      .replace('{t}', inspectedNode.tS.toFixed(2))
                      .replace('{h}', fmt(inspectedNode.h, 4))
                      .replace('{clr}', fmt(inspectedNode.clr, 4))
                  : t.chart2InspectHint}
              </p>
            </div>

            {/* SVG #3: Control Space (u_x, u_y) half-spaces & actuator box */}
            <div className={styles.chartBlock}>
              <div className={styles.chartHeader}>
                <h4 className={styles.panelTitle}>
                  <Crosshair size={15} aria-hidden="true" />
                  {t.chart3Heading}
                </h4>
                <span className={styles.tagPill}>{t.chart3Badge}</span>
              </div>
              <div className={styles.svgFrame}>
                <svg
                  className={styles.sceneSvg}
                  viewBox={`0 0 ${CS_W} ${CS_H}`}
                  role="img"
                  aria-label={t.chart3Aria}>
                  <defs>
                    <clipPath id={`${baseId}-uclip`}>
                      <rect x={csX0} y={csY0} width={csSize} height={csSize} />
                    </clipPath>
                  </defs>

                  <rect x={csX0} y={csY0} width={csSize} height={csSize} className={styles.wsBg} />

                  {/* Zero axes */}
                  <line
                    x1={csX0}
                    y1={uySvg(0)}
                    x2={csX0 + csSize}
                    y2={uySvg(0)}
                    className={styles.gridLine}
                  />
                  <line
                    x1={uxSvg(0)}
                    y1={csY0}
                    x2={uxSvg(0)}
                    y2={csY0 + csSize}
                    className={styles.gridLine}
                  />

                  <g clipPath={`url(#${baseId}-uclip)`}>
                    {/* Feasible polygon */}
                    {controlSnap.feasiblePolygon.length >= 3 && (
                      <polygon points={feasiblePolyPts} className={styles.feasiblePoly} />
                    )}

                    {/* Actuator box */}
                    <rect
                      x={uxSvg(rollout.config.actuator.uMinX)}
                      y={uySvg(rollout.config.actuator.uMaxY)}
                      width={
                        uxSvg(rollout.config.actuator.uMaxX) -
                        uxSvg(rollout.config.actuator.uMinX)
                      }
                      height={
                        uySvg(rollout.config.actuator.uMinY) -
                        uySvg(rollout.config.actuator.uMaxY)
                      }
                      className={styles.actuatorRect}
                    />

                    {/* Normalized CBF half-space boundaries */}
                    {controlSnap.halfSpaces
                      .filter(hs => hs.kind !== 'actuator')
                      .map(hs => {
                        const seg = clipLineToSquare(hs.aHat, hs.bHat, uRange);
                        if (!seg) return null;
                        return (
                          <line
                            key={hs.name}
                            x1={uxSvg(seg[0][0])}
                            y1={uySvg(seg[0][1])}
                            x2={uxSvg(seg[1][0])}
                            y2={uySvg(seg[1][1])}
                            className={
                              hs.active ? styles.halfSpaceLineActive : styles.halfSpaceLine
                            }
                          />
                        );
                      })}

                    {/* Projection line from u_nom to u_safe */}
                    <line
                      x1={uxSvg(viewUNom[0])}
                      y1={uySvg(viewUNom[1])}
                      x2={uxSvg(viewUCmd[0])}
                      y2={uySvg(viewUCmd[1])}
                      className={styles.projSegment}
                    />
                  </g>

                  {/* Outer frame & ticks */}
                  <rect x={csX0} y={csY0} width={csSize} height={csSize} className={styles.boxWall} />
                  {[-uRange, 0, uRange].map(val => (
                    <g key={`ut-${val}`}>
                      <text
                        x={uxSvg(val)}
                        y={csY0 + csSize + 13}
                        textAnchor="middle"
                        className={styles.axisLabel}>
                        {val.toFixed(1)}
                      </text>
                      <text
                        x={csX0 - 6}
                        y={uySvg(val) + 3}
                        textAnchor="end"
                        className={styles.axisLabel}>
                        {val.toFixed(1)}
                      </text>
                    </g>
                  ))}

                  {/* u_nom & u_safe dots */}
                  <circle cx={uxSvg(viewUNom[0])} cy={uySvg(viewUNom[1])} r={5.2} className={styles.dotUnom} />
                  <circle
                    cx={uxSvg(viewUCmd[0])}
                    cy={uySvg(viewUCmd[1])}
                    r={5.8}
                    className={viewSafeToExec ? styles.dotUsafe : styles.dotUsafeDanger}
                  />

                  {/* Dynamic non-overlapping pills */}
                  {csPills.map(p => (
                    <g key={p.id}>
                      <rect
                        x={p.x - p.w * 0.5}
                        y={p.y - p.h * 0.5}
                        width={p.w}
                        height={p.h}
                        rx={8.5}
                        className={p.bgCls}
                      />
                      <text x={p.x} y={p.y + 3} textAnchor="middle" className={p.textCls}>
                        {p.label}
                      </text>
                    </g>
                  ))}

                  {/* Footnote */}
                  <text
                    x={CS_W - CS_PAD_R}
                    y={CS_H - 9}
                    textAnchor="end"
                    className={styles.axisLabel}>
                    {csFootnote}
                  </text>
                </svg>
              </div>
              <div className={styles.legendRow}>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchFeasible}`} />
                  {polyEmpty ? t.chart3LegendEmpty : t.chart3LegendFeasible}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchLineAct}`} />
                  {t.chart3LegendActuator}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchLineDrift}`} />
                  {t.chart3LegendConstraint}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Strict boolean reset micro-drill */}
        <section className={styles.drillCard} aria-label={t.drillHeading}>
          <div className={styles.drillHeader}>
            <h4 className={styles.panelTitle}>
              <ShieldAlert size={16} aria-hidden="true" />
              {t.drillHeading}
            </h4>
            <div className={styles.segmentedRow}>
              <button
                type="button"
                className={styles.segBtn}
                aria-pressed={drillMode === 'safe_infeasible'}
                onClick={() => resetDrill('safe_infeasible')}>
                {t.drillModeSafe}
              </button>
              <button
                type="button"
                className={styles.segBtn}
                aria-pressed={drillMode === 'oob'}
                onClick={() => resetDrill('oob')}>
                {t.drillModeOob}
              </button>
            </div>
          </div>

          <div className={styles.drillStatusRow}>
            <span>status={drill.status}</span>
            <span>latched={String(drill.latched)}</span>
            <span>min_h={fmt(drill.minH, 4)}</span>
            <span>
              u_cmd=({drill.uCmd[0].toFixed(1)}, {drill.uCmd[1].toFixed(1)})
            </span>
          </div>

          <div className={styles.drillBtnRow}>
            <button
              type="button"
              className={`${styles.actionBtn} ${styles.actionDanger}`}
              onClick={handleDrillTrigger}>
              {t.drillTriggerBtn}
            </button>
            <button
              type="button"
              className={`${styles.actionBtn} ${styles.actionPrimary}`}
              onClick={handleDrillResetTrue}>
              {t.drillResetTrueBtn}
            </button>
            <button
              type="button"
              className={styles.actionBtn}
              onClick={() => resetDrill(drillMode)}>
              {t.drillRestartBtn}
            </button>
          </div>

          <div className={styles.ackRow}>
            <span className={styles.fieldHint}>{t.drillInvalidLabel}</span>
            {INVALID_ACK_SAMPLES.map(sample => (
              <button
                key={sample.label}
                type="button"
                className={styles.ackChip}
                onClick={() => handleDrillInvalidAck(sample.label, sample.value)}>
                {sample.label}
              </button>
            ))}
          </div>

          <ul className={styles.drillLog} aria-live="polite">
            {drill.events.map((ev, i) => (
              <li key={`${i}-${ev.kind}`}>{formatDrillEvent(ev)}</li>
            ))}
          </ul>
        </section>

        {/* Collapsible Python CLI reference tables */}
        <section className={styles.cardPanel}>
          <button
            type="button"
            className={styles.diagToggle}
            aria-expanded={diagOpen}
            aria-controls={diagPanelId}
            onClick={() => setDiagOpen(prev => !prev)}>
            <span>{t.diagTitle}</span>
            <span className={styles.diagToggleMeta}>
              {diagOpen ? (
                <>
                  {t.diagHide}
                  <ChevronUp size={16} aria-hidden="true" />
                </>
              ) : (
                <>
                  {t.diagShow}
                  <ChevronDown size={16} aria-hidden="true" />
                </>
              )}
            </span>
          </button>

          {diagOpen && (
            <div className={styles.diagBody} id={diagPanelId}>
              <h5 className={styles.diagSubhead}>{t.diagPresetsHeading}</h5>
              <div className={styles.tableScroll}>
                <table className={styles.diagTable}>
                  <thead>
                    <tr>
                      <th>experiment</th>
                      <th>min_h</th>
                      <th>min_clr (m)</th>
                      <th>goal_tick</th>
                      <th>int_ticks</th>
                      <th>deadlock</th>
                      <th>fail_closed</th>
                      <th>note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {refs.presets.map(r => (
                      <tr key={r.experiment}>
                        <td>{r.experiment}</td>
                        <td>{fmt(r.minH, 4)}</td>
                        <td>{fmt(r.minObsClr, 4)}</td>
                        <td>{r.goalReached ? String(r.goalTick) : '—'}</td>
                        <td>{r.intTicks}</td>
                        <td>{r.deadlock ? `tick=${r.deadlockTick}` : 'false'}</td>
                        <td>{String(r.failClosed)}</td>
                        <td>{r.note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <h5 className={styles.diagSubhead}>{t.diagAlphaHeading}</h5>
              <div className={styles.tableScroll}>
                <table className={styles.diagTable}>
                  <thead>
                    <tr>
                      <th>alpha</th>
                      <th>alpha*dt</th>
                      <th>first_tick</th>
                      <th>first_h</th>
                      <th>min_h</th>
                      <th>int_ticks</th>
                      <th>goal_tick</th>
                    </tr>
                  </thead>
                  <tbody>
                    {refs.alphaRuns.map(r => (
                      <tr key={r.alpha}>
                        <td>{r.alpha.toFixed(1)}</td>
                        <td>{r.alpha_dt.toFixed(3)}</td>
                        <td>{r.first_intervention_tick ?? '—'}</td>
                        <td>{fmt(r.first_intervention_h, 4)}</td>
                        <td>{fmt(r.min_h, 4)}</td>
                        <td>{r.intervention_ticks}</td>
                        <td>{r.goal_reached_tick ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <h5 className={styles.diagSubhead}>{t.diagInfHeading}</h5>
              <div className={styles.tableScroll}>
                <table className={styles.diagTable}>
                  <thead>
                    <tr>
                      <th>case</th>
                      <th>status</th>
                      <th>min_h</th>
                      <th>u_safe</th>
                      <th>reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Case A (drift_sat)</td>
                      <td>{refs.caseA.status}</td>
                      <td>{fmt(refs.caseA.min_h, 4)}</td>
                      <td>({refs.caseA.u_safe[0].toFixed(1)}, {refs.caseA.u_safe[1].toFixed(1)})</td>
                      <td>{refs.caseA.reason}</td>
                    </tr>
                    <tr>
                      <td>Case B (init_oob)</td>
                      <td>{refs.caseB.status}</td>
                      <td>{fmt(refs.caseB.min_h, 4)}</td>
                      <td>({refs.caseB.u_safe[0].toFixed(1)}, {refs.caseB.u_safe[1].toFixed(1)})</td>
                      <td>{refs.caseB.reason}</td>
                    </tr>
                    <tr>
                      <td>Case C (closed_lp)</td>
                      <td>{refs.caseC.fail_closed_latched ? 'FAIL_CLOSED_LATCHED' : 'OK'}</td>
                      <td>{fmt(refs.caseC.min_h, 4)}</td>
                      <td>(0.0, 0.0)</td>
                      <td>{refs.caseC.fail_closed_reason}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      </div>
    </figure>
  );
}
