import React, {useId, useMemo, useRef, useState} from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Gauge,
  RotateCcw,
  Ruler,
  ShieldAlert,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import {safetyEnvelopePlaygroundText} from './messages';
import {
  DEFAULT_ROBOT_SAFETY_CONFIG,
  DEFAULT_SSM_PARAMS,
  INVALID_ACK_SAMPLES,
  PRESET_ORDER,
  STATE_ARMED,
  STATE_ESTOP_LATCHED,
  STATE_SAFE_IDLE,
  SafetyEnvelopeSimulator,
  computeSandboxReferenceData,
  createPresetParams,
  evaluatePlaygroundSnapshot,
  type CurvePoint,
  type PlaygroundParams,
  type PresetId,
  type SafetyState,
} from './simulation';
import styles from './styles.module.css';

// SVG viewBoxes
const G_W = 640;
const G_H = 248;
const G_PAD_X = 18;
const G_BAR_W = G_W - G_PAD_X * 2;

const S_W = 640;
const S_H = 218;
const S_PAD_L = 18;
const S_PAD_R = 18;
const S_BAR_W = S_W - S_PAD_L - S_PAD_R;

const B_W = 640;
const B_H = 266;
const B_PAD_L = 52;
const B_PAD_R = 24;
const B_PAD_T = 26;
const B_PAD_B = 38;
const B_PLOT_W = B_W - B_PAD_L - B_PAD_R;
const B_PLOT_H = B_H - B_PAD_T - B_PAD_B;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(Math.max(v, lo), hi);
}

function fmt(v: number | null | undefined, digits = 3): string {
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
    for (let attempt = 0; attempt < 8; attempt++) {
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

function polylineFromPoints(
  pts: readonly CurvePoint[],
  sx: (x: number) => number,
  sy: (v: number) => number,
): string {
  return pts.map(p => `${sx(p.x).toFixed(1)},${sy(p.v).toFixed(1)}`).join(' ');
}

type DrillEvent =
  | {readonly kind: 'ready'}
  | {readonly kind: 'estop'; readonly tick: number; readonly gap: string}
  | {readonly kind: 'step'; readonly tick: number; readonly t: string; readonly state: SafetyState; readonly v: string}
  | {readonly kind: 'cruise'; readonly state: SafetyState; readonly v: string}
  | {readonly kind: 'reject_moving'; readonly v: string}
  | {readonly kind: 'reject_fault'}
  | {readonly kind: 'reject_invalid'; readonly val: string}
  | {readonly kind: 'reset_ok'}
  | {readonly kind: 'armed'};

interface DrillSnapshot {
  readonly state: SafetyState;
  readonly tick: number;
  readonly tS: number;
  readonly vRobotMps: number;
  readonly estopLatched: boolean;
  readonly estopReason: string;
  readonly events: readonly DrillEvent[];
}

function makeDrillSimulator(mRKg: number, brakeDelayMs: number): SafetyEnvelopeSimulator {
  const sim = new SafetyEnvelopeSimulator(
    {
      enforceSsm: true,
      enforcePflCap: false,
      brakeDelayS: brakeDelayMs / 1000,
      mRKg,
    },
    {initialRobotXM: 0.0, initialHumanXM: 3.0},
  );
  // Warm up 51 ticks (0..50) so tick 50 (t=0.50 s) is the last accepted cruise command.
  for (let i = 0; i < 51; i++) {
    sim.step(0.6, 0.0, 0.0);
  }
  return sim;
}

function readDrillSnapshot(
  sim: SafetyEnvelopeSimulator,
  events: readonly DrillEvent[],
): DrillSnapshot {
  return {
    state: sim.state,
    tick: sim.tickIndex - 1,
    tS: Math.max(0, sim.tS - sim.config.dtS),
    vRobotMps: sim.vRobotMps,
    estopLatched: sim.estopLatched,
    estopReason: sim.estopReason,
    events,
  };
}

interface InspectPoint {
  readonly tag: string;
  readonly x: number;
  readonly v: number;
  readonly t: number;
}

export default function SafetyEnvelopePlayground(): React.JSX.Element {
  const t = safetyEnvelopePlaygroundText();
  const baseId = useId().replace(/:/g, '');
  const diagPanelId = `${baseId}-diag-panel`;

  const [preset, setPreset] = useState<PresetId>('sharp_edge_e');
  const [params, setParams] = useState<PlaygroundParams>(() =>
    createPresetParams('sharp_edge_e'),
  );
  const [inspectedPt, setInspectedPt] = useState<InspectPoint | null>(null);
  const [diagOpen, setDiagOpen] = useState<boolean>(false);

  const simRef = useRef<SafetyEnvelopeSimulator | null>(null);
  if (simRef.current === null) {
    simRef.current = makeDrillSimulator(params.mRKg, params.brakeDelayMs);
  }
  const [drill, setDrill] = useState<DrillSnapshot>(() =>
    readDrillSnapshot(simRef.current!, [{kind: 'ready'}]),
  );

  const snap = useMemo(() => evaluatePlaygroundSnapshot(params), [params]);
  const refs = useMemo(() => computeSandboxReferenceData(), []);

  const updateParam = <K extends keyof PlaygroundParams>(
    key: K,
    value: PlaygroundParams[K],
  ) => {
    setInspectedPt(null);
    setParams(prev => ({...prev, [key]: value}));
  };

  const resetDrill = (mRKg: number, brakeDelayMs: number) => {
    const nextSim = makeDrillSimulator(mRKg, brakeDelayMs);
    simRef.current = nextSim;
    setDrill(readDrillSnapshot(nextSim, [{kind: 'ready'}]));
  };

  const handleSelectPreset = (next: PresetId) => {
    const nextParams = createPresetParams(next);
    setPreset(next);
    setParams(nextParams);
    setInspectedPt(null);
    resetDrill(nextParams.mRKg, nextParams.brakeDelayMs);
  };

  const pushDrillEvent = (sim: SafetyEnvelopeSimulator, ev: DrillEvent) => {
    setDrill(prev => readDrillSnapshot(sim, [ev, ...prev.events].slice(0, 6)));
  };

  const handleDrillEstop = () => {
    const sim = simRef.current!;
    const lastAccept = sim.lastAcceptedCmdTimeS ?? sim.tS;
    const gap = Math.max(0, sim.tS - lastAccept);
    const rec = sim.step(0.6, 0.0, 0.0, {
      estopRequest: true,
      estopReason: 'operator_mushroom_estop',
    });
    pushDrillEvent(sim, {kind: 'estop', tick: rec.tick, gap: gap.toFixed(2)});
  };

  const handleDrillStep5 = () => {
    const sim = simRef.current!;
    let last = sim.history[sim.history.length - 1];
    for (let i = 0; i < 5; i++) {
      last = sim.step(0.6, 0.0, 0.0);
    }
    pushDrillEvent(sim, {
      kind: 'step',
      tick: last.tick,
      t: last.tS.toFixed(2),
      state: sim.state,
      v: sim.vRobotMps.toFixed(3),
    });
  };

  const handleDrillHalt = () => {
    const sim = simRef.current!;
    let last = sim.history[sim.history.length - 1];
    for (let i = 0; i < 60 && sim.vRobotMps > 0.0; i++) {
      last = sim.step(0.6, 0.0, 0.0);
    }
    pushDrillEvent(sim, {
      kind: 'step',
      tick: last.tick,
      t: last.tS.toFixed(2),
      state: sim.state,
      v: sim.vRobotMps.toFixed(3),
    });
  };

  const handleDrillCruise = () => {
    const sim = simRef.current!;
    for (let i = 0; i < 5; i++) {
      sim.step(0.6, 0.0, 0.0);
    }
    pushDrillEvent(sim, {
      kind: 'cruise',
      state: sim.state,
      v: sim.vRobotMps.toFixed(3),
    });
  };

  const handleDrillInvalidAck = (label: string, value: unknown) => {
    const sim = simRef.current!;
    const ok = sim.resetEstop(value, params.frameAgeS <= DEFAULT_SSM_PARAMS.maxFrameAgeS);
    if (!ok) {
      pushDrillEvent(sim, {kind: 'reject_invalid', val: label});
    }
  };

  const handleDrillResetTrue = () => {
    const sim = simRef.current!;
    const faultCleared = params.frameAgeS <= DEFAULT_SSM_PARAMS.maxFrameAgeS;
    if (sim.vRobotMps > 1e-9) {
      sim.resetEstop(true, faultCleared);
      pushDrillEvent(sim, {kind: 'reject_moving', v: sim.vRobotMps.toFixed(3)});
      return;
    }
    if (!faultCleared) {
      sim.resetEstop(true, false);
      pushDrillEvent(sim, {kind: 'reject_fault'});
      return;
    }
    const ok = sim.resetEstop(true, true);
    if (ok) {
      pushDrillEvent(sim, {kind: 'reset_ok'});
    }
  };

  const handleDrillArm = () => {
    const sim = simRef.current!;
    if (sim.arm(true)) {
      pushDrillEvent(sim, {kind: 'armed'});
    }
  };

  const formatDrillEvent = (ev: DrillEvent): string => {
    switch (ev.kind) {
      case 'ready':
        return t.drillLogReady;
      case 'estop':
        return t.drillLogEstop.replace('{tick}', String(ev.tick)).replace('{gap}', ev.gap);
      case 'step':
        return t.drillLogStep
          .replace('{tick}', String(ev.tick))
          .replace('{t}', ev.t)
          .replace('{state}', ev.state)
          .replace('{v}', ev.v);
      case 'cruise':
        return t.drillLogCruise.replace('{state}', ev.state).replace('{v}', ev.v);
      case 'reject_moving':
        return t.drillLogRejectMoving.replace('{v}', ev.v);
      case 'reject_fault':
        return t.drillLogRejectFault;
      case 'reject_invalid':
        return t.drillLogRejectInvalid.replace('{val}', ev.val);
      case 'reset_ok':
        return t.drillLogResetOk;
      case 'armed':
        return t.drillLogArmed;
    }
  };

  // Overall top-level status verdict
  const pressureFirst = snap.impact.pressureExceeded && !snap.impact.forceExceeded;
  const ssmBreached = !snap.frameStale && params.separationM <= snap.ssmCurrent.sPM;
  const isDanger =
    snap.frameStale ||
    snap.impact.forceExceeded ||
    snap.impact.pressureExceeded ||
    params.degradedDecel;
  const isWarn = !isDanger && ssmBreached;

  const badgeLabel = snap.frameStale
    ? t.badgeStale
    : pressureFirst
      ? t.badgePressure
      : snap.impact.forceExceeded || snap.impact.pressureExceeded
        ? t.badgeForce
        : params.degradedDecel
          ? t.badgeDecel
          : ssmBreached
            ? t.badgeSsmWarn
            : t.badgeSafe;
  const badgeCls = isDanger
    ? styles.badgeDanger
    : isWarn
      ? styles.badgeWarn
      : styles.badgeSuccess;
  const bannerCls = isDanger
    ? styles.alertDanger
    : isWarn
      ? styles.alertWarn
      : styles.alertSuccess;

  const verdictTitle = snap.frameStale
    ? t.verdictStaleTitle
    : pressureFirst
      ? t.verdictPressureFirstTitle
      : snap.impact.forceExceeded || snap.impact.pressureExceeded
        ? t.verdictForceTitle
        : params.degradedDecel
          ? t.verdictDecelTitle
          : ssmBreached
            ? t.verdictSsmTitle
            : t.verdictSafeTitle;

  const verdictBody = snap.frameStale
    ? t.verdictStaleBody
    : pressureFirst
      ? t.verdictPressureFirstBody
          .replace('{f}', snap.impact.peakForceN.toFixed(1))
          .replace('{p}', (snap.impact.peakPressurePa / 1000).toFixed(1))
      : snap.impact.forceExceeded || snap.impact.pressureExceeded
        ? t.verdictForceBody
            .replace('{v}', params.vRobotMps.toFixed(2))
            .replace('{vmax}', snap.impact.maxAllowedRelSpeedMps.toFixed(3))
            .replace('{lim}', t.limitingNames[snap.impact.limitingFactor])
        : params.degradedDecel
          ? t.verdictDecelBody.replace(
              '{ratio}',
              snap.braking.decelDistanceRatio !== null
                ? snap.braking.decelDistanceRatio.toFixed(2)
                : '—',
            )
          : ssmBreached
            ? t.verdictSsmBody
                .replace('{sep}', params.separationM.toFixed(2))
                .replace('{sp}', snap.ssmCurrent.sPM.toFixed(3))
                .replace('{vcap}', snap.vSsmCapMps.toFixed(3))
            : t.verdictSafeBody;

  // =========================================================================
  // SVG #1: Impact E_k / F_max / p_max threshold gauges
  // =========================================================================
  const fMaxScale = Math.max(220, snap.impact.peakForceN * 1.15);
  const pKpa = snap.impact.peakPressurePa / 1000;
  const pMaxScale = Math.max(380, pKpa * 1.15);
  const ekMaxScale = Math.max(0.8, snap.impact.kineticEnergyJ * 1.2);
  const speedScale = Math.max(
    1.6,
    params.vRobotMps * 1.15,
    snap.impact.maxSpeedForceMps * 1.1,
    Math.min(4.0, snap.impact.maxSpeedPressureMps) * 1.05,
  );

  const ekPillText = `${snap.impact.kineticEnergyJ.toFixed(3)} J`;
  const fPillText = `${snap.impact.peakForceN.toFixed(1)} N · ${
    snap.impact.forceExceeded ? t.chart1Exceeded : t.chart1Within
  }`;
  const pPillText = `${pKpa.toFixed(1)} kPa · ${
    snap.impact.pressureExceeded ? t.chart1Exceeded : t.chart1Within
  }`;
  const ekPillW = estimateSvgPillWidth(ekPillText);
  const fPillW = estimateSvgPillWidth(fPillText);
  const pPillW = estimateSvgPillWidth(pPillText);
  const limPillText = t.limitingNames[snap.impact.limitingFactor];
  const limPillW = estimateSvgPillWidth(limPillText);

  // =========================================================================
  // SVG #2: SSM stacked separation bar
  // =========================================================================
  const sScaleMax = Math.max(
    2.2,
    snap.ssmCurrent.sPM * 1.14,
    params.separationM * 1.12,
  );
  const sxSep = (val: number) => S_PAD_L + clamp(val / sScaleMax, 0, 1) * S_BAR_W;

  const curSpPill = snap.frameStale
    ? t.chart2StalePill
    : `S_p = ${snap.ssmCurrent.sPM.toFixed(3)} m`;
  const baseSpPill = `S_p = ${snap.ssmNominal.sPM.toFixed(3)} m`;
  const sepMarkerPill = `S_sep = ${params.separationM.toFixed(2)} m`;
  const curSpPillW = estimateSvgPillWidth(curSpPill);
  const baseSpPillW = estimateSvgPillWidth(baseSpPill);
  const sepMarkerPillW = estimateSvgPillWidth(sepMarkerPill);
  const sepMarkerCx = clampPillCenterX(
    sxSep(params.separationM),
    sepMarkerPillW,
    S_PAD_L,
    S_W - S_PAD_R,
  );

  const sAxisTicks: number[] = [];
  const sStep = sScaleMax <= 2.6 ? 0.5 : 1.0;
  for (let val = 0; val <= sScaleMax + 1e-6; val += sStep) {
    sAxisTicks.push(Number(val.toFixed(2)));
  }

  // =========================================================================
  // SVG #3: 100 Hz braking velocity-distance curves
  // =========================================================================
  const showDecelOverlay = params.degradedDecel || params.preset === 'decel_fault';
  const bMaxX = Math.max(
    snap.braking.wallXM * 1.06,
    showDecelOverlay
      ? Math.max(
          ...snap.braking.degradedDecelPts.map(p => p.x),
          ...snap.braking.nominalDecelPts.map(p => p.x),
        ) * 1.06
      : 0,
    0.55,
  );
  const bMaxV = Math.max(
    0.9,
    params.vRobotMps * 1.2,
    showDecelOverlay ? 0.96 : 0,
  );
  const bx = (x: number) => B_PAD_L + clamp(x / bMaxX, 0, 1) * B_PLOT_W;
  const by = (v: number) => B_PAD_T + B_PLOT_H - clamp(v / bMaxV, 0, 1) * B_PLOT_H;

  const ssmEndPt = snap.braking.ssmPflPts[snap.braking.ssmPflPts.length - 1];
  const pflEndPt = snap.braking.pflOnlyPts[snap.braking.pflOnlyPts.length - 1];
  const unprotEndPt = snap.braking.unprotectedPts[snap.braking.unprotectedPts.length - 1];
  const degEndPt = snap.braking.degradedDecelPts[snap.braking.degradedDecelPts.length - 1];
  const nomEndPt = snap.braking.nominalDecelPts[snap.braking.nominalDecelPts.length - 1];

  const wallPillW = estimateSvgPillWidth(t.chart3TagWall);
  const ssmPillW = estimateSvgPillWidth(t.chart3TagSsmStop);
  const degRatioStr =
    snap.braking.decelDistanceRatio !== null
      ? snap.braking.decelDistanceRatio.toFixed(2)
      : '—';
  const degPillText = t.chart3TagDegStop.replace('{ratio}', degRatioStr);
  const degPillW = estimateSvgPillWidth(degPillText);

  const brakingPills = placePillsNonOverlapping(
    [
      {
        id: 'wall',
        label: t.chart3TagWall,
        rawX: bx(snap.braking.wallXM),
        rawY: B_PAD_T + 14,
        w: wallPillW,
        h: 18,
        bgCls: styles.pillBgNeutral,
        textCls: styles.pillTextNeutral,
      },
      {
        id: 'ssm',
        label: t.chart3TagSsmStop,
        rawX: bx(ssmEndPt.x),
        rawY: by(ssmEndPt.v) - 22,
        w: ssmPillW,
        h: 18,
        bgCls: styles.pillBgInfo,
        textCls: styles.pillTextInfo,
      },
      ...(showDecelOverlay
        ? [
            {
              id: 'deg',
              label: degPillText,
              rawX: bx(degEndPt.x),
              rawY: by(degEndPt.v) - 44,
              w: degPillW,
              h: 18,
              bgCls: styles.pillBgDanger,
              textCls: styles.pillTextDanger,
            },
          ]
        : []),
    ],
    B_PAD_L,
    B_W - B_PAD_R,
    B_PAD_T,
    B_PAD_T + B_PLOT_H,
  );

  const xTicksB = [0, 0.25, 0.5, 0.75, 1].map(f => Number((f * bMaxX).toFixed(2)));
  const yTicksB = [0, 0.25, 0.5, 0.75, 1].map(f => Number((f * bMaxV).toFixed(2)));

  const renderStackedBar = (
    y: number,
    h: number,
    sH: number,
    sR: number,
    sS: number,
    margin: number,
    stale: boolean,
  ) => {
    const x0 = S_PAD_L;
    const wSh = (sH / sScaleMax) * S_BAR_W;
    const wSr = (sR / sScaleMax) * S_BAR_W;
    const wSs = (sS / sScaleMax) * S_BAR_W;
    const wM = (margin / sScaleMax) * S_BAR_W;
    return (
      <g>
        <rect x={x0} y={y} width={S_BAR_W} height={h} rx={5} className={styles.trackBg} />
        <rect x={x0} y={y} width={Math.max(0, wSh)} height={h} rx={3} className={styles.segSh} />
        <rect x={x0 + wSh} y={y} width={Math.max(0, wSr)} height={h} className={styles.segSr} />
        <rect
          x={x0 + wSh + wSr}
          y={y}
          width={Math.max(0, wSs)}
          height={h}
          className={styles.segSs}
        />
        <rect
          x={x0 + wSh + wSr + wSs}
          y={y}
          width={Math.max(0, wM)}
          height={h}
          className={styles.segMargin}
        />
        {stale && (
          <rect
            x={x0}
            y={y}
            width={S_BAR_W}
            height={h}
            rx={5}
            className={styles.segStaleOverlay}
            fillOpacity={0.38}
          />
        )}
      </g>
    );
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
              <RotateCcw size={15} aria-hidden="true" />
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
              <span className={styles.miniLabel}>{t.contactModeLabel}</span>
              <div
                className={styles.segmentedRow2}
                role="group"
                aria-label={t.contactModeLabel}>
                <button
                  type="button"
                  className={styles.segBtn}
                  aria-pressed={!params.clampingMode}
                  onClick={() => updateParam('clampingMode', false)}>
                  {t.modeTransient}
                </button>
                <button
                  type="button"
                  className={styles.segBtn}
                  aria-pressed={params.clampingMode}
                  onClick={() => updateParam('clampingMode', true)}>
                  {t.modeClamping}
                </button>
              </div>
            </div>

            <div className={styles.controlGroup}>
              <span className={styles.miniLabel}>{t.decelModeLabel}</span>
              <div
                className={styles.segmentedRow2}
                role="group"
                aria-label={t.decelModeLabel}>
                <button
                  type="button"
                  className={styles.segBtn}
                  aria-pressed={!params.degradedDecel}
                  onClick={() => updateParam('degradedDecel', false)}>
                  {t.decelNominal}
                </button>
                <button
                  type="button"
                  className={styles.segBtn}
                  aria-pressed={params.degradedDecel}
                  onClick={() => updateParam('degradedDecel', true)}>
                  {t.decelDegraded}
                </button>
              </div>
            </div>

            <div className={styles.sliderList}>
              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-vr`}>{t.speedLabel}</label>
                  <span className={styles.sliderValue}>{params.vRobotMps.toFixed(2)} m/s</span>
                </div>
                <input
                  id={`${baseId}-vr`}
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.01}
                  value={params.vRobotMps}
                  onChange={e => updateParam('vRobotMps', Number(e.target.value))}
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-mr`}>{t.massLabel}</label>
                  <span className={styles.sliderValue}>{params.mRKg.toFixed(1)} kg</span>
                </div>
                <input
                  id={`${baseId}-mr`}
                  type="range"
                  min={1}
                  max={15}
                  step={0.5}
                  value={params.mRKg}
                  onChange={e => updateParam('mRKg', Number(e.target.value))}
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-area`}>{t.areaLabel}</label>
                  <span className={styles.sliderValue}>
                    {params.effectiveAreaCm2.toFixed(1)} cm² ({(params.effectiveAreaCm2 * 1e-4).toExponential(1)} m²)
                  </span>
                </div>
                <input
                  id={`${baseId}-area`}
                  type="range"
                  min={1}
                  max={40}
                  step={0.5}
                  value={params.effectiveAreaCm2}
                  onChange={e => updateParam('effectiveAreaCm2', Number(e.target.value))}
                />
                <div className={styles.quickRow}>
                  <button
                    type="button"
                    className={`${styles.miniChipBtn} ${
                      Math.abs(params.effectiveAreaCm2 - 20) < 0.01 ? styles.miniChipBtnActive : ''
                    }`}
                    onClick={() => updateParam('effectiveAreaCm2', 20)}>
                    {t.areaChipD}
                  </button>
                  <button
                    type="button"
                    className={`${styles.miniChipBtn} ${
                      Math.abs(params.effectiveAreaCm2 - 2) < 0.01 ? styles.miniChipBtnActive : ''
                    }`}
                    onClick={() => updateParam('effectiveAreaCm2', 2)}>
                    {t.areaChipE}
                  </button>
                </div>
              </div>

              <div className={styles.toggleBlock}>
                <label className={styles.toggleRow} htmlFor={`${baseId}-kr-inf`}>
                  <input
                    id={`${baseId}-kr-inf`}
                    type="checkbox"
                    checked={params.kRigid}
                    onChange={e => updateParam('kRigid', e.target.checked)}
                  />
                  <span>{t.rigidShellToggle}</span>
                </label>
                <p className={styles.fieldHint}>{t.rigidShellHint}</p>
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-kr`}>{t.stiffnessLabel}</label>
                  <span className={styles.sliderValue}>
                    {params.kRigid ? '∞' : `${(params.kRFiniteNPerM / 1000).toFixed(0)} kN/m`}
                  </span>
                </div>
                <input
                  id={`${baseId}-kr`}
                  type="range"
                  min={5000}
                  max={60000}
                  step={1000}
                  disabled={params.kRigid}
                  value={params.kRFiniteNPerM}
                  onChange={e => updateParam('kRFiniteNPerM', Number(e.target.value))}
                />
              </div>

              <div className={styles.sumChip}>
                <span>{t.keffPrefix}</span>
                <code>{(snap.kEffNPerM / 1000).toFixed(2)} kN/m</code>
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-age`}>{t.frameAgeLabel}</label>
                  <span
                    className={`${styles.sliderValue} ${
                      snap.frameStale ? styles.valDanger : ''
                    }`}>
                    {params.frameAgeS.toFixed(2)} s
                  </span>
                </div>
                <input
                  id={`${baseId}-age`}
                  type="range"
                  min={0}
                  max={0.35}
                  step={0.01}
                  value={params.frameAgeS}
                  onChange={e => updateParam('frameAgeS', Number(e.target.value))}
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-sep`}>{t.sepLabel}</label>
                  <span className={styles.sliderValue}>{params.separationM.toFixed(2)} m</span>
                </div>
                <input
                  id={`${baseId}-sep`}
                  type="range"
                  min={0.2}
                  max={2.5}
                  step={0.02}
                  value={params.separationM}
                  onChange={e => updateParam('separationM', Number(e.target.value))}
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-lag`}>{t.brakeLagLabel}</label>
                  <span className={styles.sliderValue}>{params.brakeDelayMs} ms</span>
                </div>
                <input
                  id={`${baseId}-lag`}
                  type="range"
                  min={0}
                  max={80}
                  step={5}
                  value={params.brakeDelayMs}
                  onChange={e => updateParam('brakeDelayMs', Number(e.target.value))}
                />
              </div>
            </div>
          </div>

          {/* Right Viewport */}
          <div className={styles.viewportCol}>
            {/* Live Verdict Banner */}
            <div className={`${styles.alertBanner} ${bannerCls}`} role="status" aria-live="polite">
              {isDanger ? (
                <AlertOctagon size={16} aria-hidden="true" />
              ) : isWarn ? (
                <AlertTriangle size={16} aria-hidden="true" />
              ) : (
                <ShieldCheck size={16} aria-hidden="true" />
              )}
              <div>
                <strong>{verdictTitle}</strong>
                {' — '}
                <span>{verdictBody}</span>
              </div>
            </div>

            {/* 6 KPI Summary Cards */}
            <dl className={styles.kpiGrid}>
              <div className={styles.kpiCard}>
                <dt>{t.kpiMuEkLabel}</dt>
                <dd>
                  {snap.impact.reducedMassKg.toFixed(3)} kg / {snap.impact.kineticEnergyJ.toFixed(3)} J
                  <span className={styles.kpiSub}>
                    {params.clampingMode ? t.kpiClampingNote : t.kpiTransientNote}
                  </span>
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiForceLabel}</dt>
                <dd className={snap.impact.forceExceeded ? styles.valDanger : styles.valSafe}>
                  {snap.impact.peakForceN.toFixed(1)} N
                  <span className={styles.kpiSub}>
                    {snap.impact.forceExceeded ? t.chart1Exceeded : t.chart1Within}
                  </span>
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiPressureLabel}</dt>
                <dd className={snap.impact.pressureExceeded ? styles.valDanger : styles.valSafe}>
                  {pKpa.toFixed(1)} kPa
                  <span className={styles.kpiSub}>
                    {snap.impact.pressureExceeded ? t.chart1Exceeded : t.chart1Within}
                  </span>
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiVmaxLabel}</dt>
                <dd>
                  {snap.impact.maxAllowedRelSpeedMps.toFixed(3)} m/s
                  <span className={styles.kpiSub}>
                    {t.limitingNames[snap.impact.limitingFactor]}
                  </span>
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiSsmLabel}</dt>
                <dd className={snap.frameStale || ssmBreached ? styles.valDanger : styles.valSafe}>
                  {snap.frameStale ? 'FRAME_STALE' : `${snap.ssmCurrent.sPM.toFixed(3)} m`}
                  <span className={styles.kpiSub}>
                    {snap.frameStale
                      ? t.kpiStaleNote
                      : `Δ = ${snap.ssmMarginM !== null ? snap.ssmMarginM.toFixed(3) : '—'} m`}
                  </span>
                </dd>
              </div>
              <div className={styles.kpiCard}>
                <dt>{t.kpiVcapStopLabel}</dt>
                <dd>
                  {snap.vSsmCapMps.toFixed(3)} m/s
                  <span className={styles.kpiSub}>
                    d = {snap.braking.ssmPflSummary.brakingDistanceM.toFixed(3)} m
                  </span>
                </dd>
              </div>
            </dl>

            {/* SVG #1: Impact Energy / Force / Pressure Threshold Gauges */}
            <div className={styles.chartBlock}>
              <div className={styles.chartHeader}>
                <h4 className={styles.panelTitle}>
                  <Gauge size={15} aria-hidden="true" />
                  {t.chart1Heading}
                </h4>
                <span className={styles.tagPill}>{t.chart1Badge}</span>
              </div>
              <div className={styles.svgFrame}>
                <svg
                  className={styles.sceneSvg}
                  viewBox={`0 0 ${G_W} ${G_H}`}
                  role="img"
                  aria-label={t.chart1Aria}>
                  {/* Bar 1: Kinetic Energy */}
                  <text x={G_PAD_X} y={23} className={styles.svgHeading}>
                    {t.chart1EnergyLabel}
                  </text>
                  <rect
                    x={G_W - G_PAD_X - ekPillW}
                    y={10}
                    width={ekPillW}
                    height={18}
                    rx={9}
                    className={styles.pillBgNeutral}
                  />
                  <text
                    x={G_W - G_PAD_X - ekPillW * 0.5}
                    y={22.2}
                    textAnchor="middle"
                    className={styles.pillTextNeutral}>
                    {ekPillText}
                  </text>
                  <rect x={G_PAD_X} y={33} width={G_BAR_W} height={20} rx={5} className={styles.trackBg} />
                  <rect
                    x={G_PAD_X}
                    y={33}
                    width={clamp(snap.impact.kineticEnergyJ / ekMaxScale, 0, 1) * G_BAR_W}
                    height={20}
                    rx={5}
                    className={styles.barInfo}
                  />
                  <line
                    x1={G_PAD_X + (0.5 / ekMaxScale) * G_BAR_W}
                    y1={30}
                    x2={G_PAD_X + (0.5 / ekMaxScale) * G_BAR_W}
                    y2={56}
                    className={styles.refLine}
                  />
                  <text
                    x={G_PAD_X + (0.5 / ekMaxScale) * G_BAR_W}
                    y={64}
                    textAnchor="middle"
                    className={styles.axisLabel}>
                    B=0.500 J
                  </text>

                  {/* Bar 2: Peak Force */}
                  <text x={G_PAD_X} y={84} className={styles.svgHeading}>
                    {t.chart1ForceLabel}
                  </text>
                  <rect
                    x={G_W - G_PAD_X - fPillW}
                    y={71}
                    width={fPillW}
                    height={18}
                    rx={9}
                    className={snap.impact.forceExceeded ? styles.pillBgDanger : styles.pillBgSuccess}
                  />
                  <text
                    x={G_W - G_PAD_X - fPillW * 0.5}
                    y={83.2}
                    textAnchor="middle"
                    className={snap.impact.forceExceeded ? styles.pillTextDanger : styles.pillTextSuccess}>
                    {fPillText}
                  </text>
                  <rect x={G_PAD_X} y={94} width={G_BAR_W} height={20} rx={5} className={styles.trackBg} />
                  <rect
                    x={G_PAD_X}
                    y={94}
                    width={clamp(snap.impact.peakForceN / fMaxScale, 0, 1) * G_BAR_W}
                    height={20}
                    rx={5}
                    className={snap.impact.forceExceeded ? styles.barDanger : styles.barSafe}
                  />
                  <line
                    x1={G_PAD_X + (100 / fMaxScale) * G_BAR_W}
                    y1={91}
                    x2={G_PAD_X + (100 / fMaxScale) * G_BAR_W}
                    y2={117}
                    className={styles.limitLine}
                  />
                  <text
                    x={G_PAD_X + (100 / fMaxScale) * G_BAR_W}
                    y={125}
                    textAnchor="middle"
                    className={styles.axisLabel}>
                    100.0 N
                  </text>

                  {/* Bar 3: Peak Pressure */}
                  <text x={G_PAD_X} y={145} className={styles.svgHeading}>
                    {t.chart1PressureLabel}
                  </text>
                  <rect
                    x={G_W - G_PAD_X - pPillW}
                    y={132}
                    width={pPillW}
                    height={18}
                    rx={9}
                    className={snap.impact.pressureExceeded ? styles.pillBgDanger : styles.pillBgSuccess}
                  />
                  <text
                    x={G_W - G_PAD_X - pPillW * 0.5}
                    y={144.2}
                    textAnchor="middle"
                    className={snap.impact.pressureExceeded ? styles.pillTextDanger : styles.pillTextSuccess}>
                    {pPillText}
                  </text>
                  <rect x={G_PAD_X} y={155} width={G_BAR_W} height={20} rx={5} className={styles.trackBg} />
                  <rect
                    x={G_PAD_X}
                    y={155}
                    width={clamp(pKpa / pMaxScale, 0, 1) * G_BAR_W}
                    height={20}
                    rx={5}
                    className={snap.impact.pressureExceeded ? styles.barDanger : styles.barSafe}
                  />
                  <line
                    x1={G_PAD_X + (250 / pMaxScale) * G_BAR_W}
                    y1={152}
                    x2={G_PAD_X + (250 / pMaxScale) * G_BAR_W}
                    y2={178}
                    className={styles.limitLine}
                  />
                  <text
                    x={G_PAD_X + (250 / pMaxScale) * G_BAR_W}
                    y={186}
                    textAnchor="middle"
                    className={styles.axisLabel}>
                    250.0 kPa
                  </text>

                  {/* Speed Cap Strip */}
                  <rect x={G_PAD_X} y={200} width={G_BAR_W} height={10} rx={5} className={styles.trackBg} />
                  <rect
                    x={G_PAD_X}
                    y={200}
                    width={clamp(params.vRobotMps / speedScale, 0, 1) * G_BAR_W}
                    height={10}
                    rx={5}
                    className={
                      params.vRobotMps > snap.impact.maxAllowedRelSpeedMps
                        ? styles.barDanger
                        : styles.barInfo
                    }
                  />
                  <line
                    x1={G_PAD_X + clamp(snap.impact.maxSpeedForceMps / speedScale, 0, 1) * G_BAR_W}
                    y1={196}
                    x2={G_PAD_X + clamp(snap.impact.maxSpeedForceMps / speedScale, 0, 1) * G_BAR_W}
                    y2={214}
                    className={styles.sepLine}
                  />
                  <line
                    x1={G_PAD_X + clamp(snap.impact.maxSpeedPressureMps / speedScale, 0, 1) * G_BAR_W}
                    y1={196}
                    x2={G_PAD_X + clamp(snap.impact.maxSpeedPressureMps / speedScale, 0, 1) * G_BAR_W}
                    y2={214}
                    className={styles.limitLine}
                  />
                  <text x={G_PAD_X} y={232} className={styles.svgSub}>
                    {t.chart1SpeedNote
                      .replace('{vf}', snap.impact.maxSpeedForceMps.toFixed(3))
                      .replace('{vp}', snap.impact.maxSpeedPressureMps.toFixed(3))
                      .replace('{lim}', snap.impact.limitingFactor)}
                  </text>
                  <rect
                    x={G_W - G_PAD_X - limPillW}
                    y={219}
                    width={limPillW}
                    height={18}
                    rx={9}
                    className={
                      snap.impact.limitingFactor === 'pressure'
                        ? styles.pillBgDanger
                        : styles.pillBgInfo
                    }
                  />
                  <text
                    x={G_W - G_PAD_X - limPillW * 0.5}
                    y={231.2}
                    textAnchor="middle"
                    className={
                      snap.impact.limitingFactor === 'pressure'
                        ? styles.pillTextDanger
                        : styles.pillTextInfo
                    }>
                    {limPillText}
                  </text>
                </svg>
              </div>
            </div>

            {/* SVG #2: SSM Separation Stacked Bar */}
            <div className={styles.chartBlock}>
              <div className={styles.chartHeader}>
                <h4 className={styles.panelTitle}>
                  <Ruler size={15} aria-hidden="true" />
                  {t.chart2Heading}
                </h4>
                <span className={styles.tagPill}>{t.chart2Badge}</span>
              </div>
              <div className={styles.svgFrame}>
                <svg
                  className={styles.sceneSvg}
                  viewBox={`0 0 ${S_W} ${S_H}`}
                  role="img"
                  aria-label={t.chart2Aria}>
                  {/* Row 1 header */}
                  <text x={S_PAD_L} y={22} className={styles.svgHeading}>
                    {t.chart2CurrentLabel.replace('{age}', params.frameAgeS.toFixed(2))}
                  </text>
                  <rect
                    x={S_W - S_PAD_R - curSpPillW}
                    y={9}
                    width={curSpPillW}
                    height={18}
                    rx={9}
                    className={
                      snap.frameStale || ssmBreached ? styles.pillBgDanger : styles.pillBgInfo
                    }
                  />
                  <text
                    x={S_W - S_PAD_R - curSpPillW * 0.5}
                    y={21.2}
                    textAnchor="middle"
                    className={
                      snap.frameStale || ssmBreached ? styles.pillTextDanger : styles.pillTextInfo
                    }>
                    {curSpPill}
                  </text>
                  {renderStackedBar(
                    33,
                    30,
                    snap.ssmCurrent.sHM,
                    snap.ssmCurrent.sRM,
                    snap.ssmCurrent.sSM,
                    snap.ssmCurrent.cM + snap.ssmCurrent.zDM + snap.ssmCurrent.zRM,
                    snap.frameStale,
                  )}

                  {/* S_sep marker pill lane */}
                  <rect
                    x={sepMarkerCx - sepMarkerPillW * 0.5}
                    y={74}
                    width={sepMarkerPillW}
                    height={18}
                    rx={9}
                    className={styles.pillBgNeutral}
                  />
                  <text
                    x={sepMarkerCx}
                    y={86.2}
                    textAnchor="middle"
                    className={styles.pillTextNeutral}>
                    {sepMarkerPill}
                  </text>

                  {/* Row 2 header: zero-latency baseline */}
                  <text x={S_PAD_L} y={118} className={styles.svgHeading}>
                    {t.chart2BaselineLabel}
                  </text>
                  <rect
                    x={S_W - S_PAD_R - baseSpPillW}
                    y={105}
                    width={baseSpPillW}
                    height={18}
                    rx={9}
                    className={styles.pillBgNeutral}
                  />
                  <text
                    x={S_W - S_PAD_R - baseSpPillW * 0.5}
                    y={117.2}
                    textAnchor="middle"
                    className={styles.pillTextNeutral}>
                    {baseSpPill}
                  </text>
                  {renderStackedBar(
                    130,
                    28,
                    snap.ssmNominal.sHM,
                    snap.ssmNominal.sRM,
                    snap.ssmNominal.sSM,
                    snap.ssmNominal.cM + snap.ssmNominal.zDM + snap.ssmNominal.zRM,
                    false,
                  )}

                  {/* S_sep vertical line */}
                  <line
                    x1={sxSep(params.separationM)}
                    y1={29}
                    x2={sxSep(params.separationM)}
                    y2={164}
                    className={styles.sepLine}
                  />

                  {/* Axis */}
                  <line
                    x1={S_PAD_L}
                    y1={174}
                    x2={S_W - S_PAD_R}
                    y2={174}
                    className={styles.axisLine}
                  />
                  {sAxisTicks.map(tick => (
                    <g key={`st-${tick}`}>
                      <line
                        x1={sxSep(tick)}
                        y1={174}
                        x2={sxSep(tick)}
                        y2={179}
                        className={styles.axisLine}
                      />
                      <text
                        x={sxSep(tick)}
                        y={192}
                        textAnchor="middle"
                        className={styles.axisLabel}>
                        {tick.toFixed(1)} m
                      </text>
                    </g>
                  ))}
                  <text x={S_W - S_PAD_R} y={208} textAnchor="end" className={styles.svgSub}>
                    {t.chart2InverseNote
                      .replace('{err}', fmtSci(snap.vSsmRoundTripErr))
                      .replace('{vcap}', snap.vSsmCapMps.toFixed(3))
                      .replace('{vpfl}', snap.vPflCapMps.toFixed(3))}
                  </text>
                </svg>
              </div>
              <div className={styles.legendRow}>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchSh}`} />
                  {t.chart2LegendSh}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchSr}`} />
                  {t.chart2LegendSr}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchSs}`} />
                  {t.chart2LegendSs}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchMargin}`} />
                  {t.chart2LegendMargin}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchSep}`} />
                  {t.chart2LegendSep}
                </span>
              </div>
            </div>

            {/* SVG #3: 100 Hz Braking Velocity-Distance Curves (interactive -> role="group") */}
            <div className={styles.chartBlock}>
              <div className={styles.chartHeader}>
                <h4 className={styles.panelTitle}>
                  <Activity size={15} aria-hidden="true" />
                  {t.chart3Heading}
                </h4>
                <span className={styles.tagPill}>{t.chart3Badge}</span>
              </div>
              <div className={styles.svgFrame}>
                <svg
                  className={styles.sceneSvg}
                  viewBox={`0 0 ${B_W} ${B_H}`}
                  role="group"
                  aria-label={t.chart3Aria}>
                  {/* Grid */}
                  {xTicksB.map(xv => (
                    <g key={`bx-${xv}`}>
                      <line
                        x1={bx(xv)}
                        y1={B_PAD_T}
                        x2={bx(xv)}
                        y2={B_PAD_T + B_PLOT_H}
                        className={styles.gridLine}
                      />
                      <text
                        x={bx(xv)}
                        y={B_PAD_T + B_PLOT_H + 15}
                        textAnchor="middle"
                        className={styles.axisLabel}>
                        {xv.toFixed(2)}
                      </text>
                    </g>
                  ))}
                  {yTicksB.map(yv => (
                    <g key={`by-${yv}`}>
                      <line
                        x1={B_PAD_L}
                        y1={by(yv)}
                        x2={B_W - B_PAD_R}
                        y2={by(yv)}
                        className={styles.gridLine}
                      />
                      <text
                        x={B_PAD_L - 6}
                        y={by(yv) + 3}
                        textAnchor="end"
                        className={styles.axisLabel}>
                        {yv.toFixed(2)}
                      </text>
                    </g>
                  ))}
                  <line
                    x1={B_PAD_L}
                    y1={B_PAD_T + B_PLOT_H}
                    x2={B_W - B_PAD_R}
                    y2={B_PAD_T + B_PLOT_H}
                    className={styles.axisLine}
                  />
                  <line
                    x1={B_PAD_L}
                    y1={B_PAD_T}
                    x2={B_PAD_L}
                    y2={B_PAD_T + B_PLOT_H}
                    className={styles.axisLine}
                  />
                  <text
                    x={B_PAD_L + B_PLOT_W * 0.5}
                    y={B_H - 8}
                    textAnchor="middle"
                    className={styles.axisLabel}>
                    x_robot (m)
                  </text>
                  <text x={B_PAD_L - 36} y={B_PAD_T - 10} className={styles.axisLabel}>
                    v_r (m/s)
                  </text>

                  {/* Human wall */}
                  <line
                    x1={bx(snap.braking.wallXM)}
                    y1={B_PAD_T}
                    x2={bx(snap.braking.wallXM)}
                    y2={B_PAD_T + B_PLOT_H}
                    className={styles.sepLine}
                  />

                  {/* Curves */}
                  <polyline
                    points={polylineFromPoints(snap.braking.unprotectedPts, bx, by)}
                    className={styles.curveUnprot}
                  />
                  <polyline
                    points={polylineFromPoints(snap.braking.pflOnlyPts, bx, by)}
                    className={styles.curvePfl}
                  />
                  <polyline
                    points={polylineFromPoints(snap.braking.ssmPflPts, bx, by)}
                    className={styles.curveSsm}
                  />
                  {showDecelOverlay && (
                    <>
                      <polyline
                        points={polylineFromPoints(snap.braking.nominalDecelPts, bx, by)}
                        className={styles.curveNomDecel}
                      />
                      <polyline
                        points={polylineFromPoints(snap.braking.degradedDecelPts, bx, by)}
                        className={styles.curveDegDecel}
                      />
                    </>
                  )}

                  {/* Focusable key-point markers */}
                  {[
                    {tag: 'unprotected', pt: unprotEndPt, cls: styles.markerDanger},
                    {tag: 'pfl_only', pt: pflEndPt, cls: styles.markerWarn},
                    {tag: 'ssm_and_pfl', pt: ssmEndPt, cls: styles.markerSafe},
                    ...(showDecelOverlay
                      ? [
                          {tag: 'nominal_5.0', pt: nomEndPt, cls: styles.markerSafe},
                          {tag: 'degraded_1.5', pt: degEndPt, cls: styles.markerDanger},
                        ]
                      : []),
                  ].map(({tag, pt, cls}) => (
                    <g
                      key={tag}
                      className={styles.markerHit}
                      role="button"
                      tabIndex={0}
                      aria-label={`${tag}: x=${pt.x.toFixed(3)}m, v=${pt.v.toFixed(3)}m/s, t=${pt.t.toFixed(2)}s`}
                      onClick={() => setInspectedPt({tag, ...pt})}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setInspectedPt({tag, ...pt});
                        }
                      }}>
                      <circle cx={bx(pt.x)} cy={by(pt.v)} r={10} fill="transparent" />
                      <circle cx={bx(pt.x)} cy={by(pt.v)} r={7} className={styles.markerFocus} />
                      <circle cx={bx(pt.x)} cy={by(pt.v)} r={4.2} className={cls} />
                    </g>
                  ))}

                  {/* Non-overlapping SVG Pills */}
                  {brakingPills.map(pill => (
                    <g key={pill.id}>
                      <rect
                        x={pill.x - pill.w * 0.5}
                        y={pill.y - pill.h * 0.5}
                        width={pill.w}
                        height={pill.h}
                        rx={9}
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
              </div>
              <div className={styles.legendRow}>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchLineUnprot}`} />
                  {t.chart3LegendUnprot}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchLinePfl}`} />
                  {t.chart3LegendPfl}
                </span>
                <span>
                  <i className={`${styles.swatch} ${styles.swatchLineSsm}`} />
                  {t.chart3LegendSsm}
                </span>
                {showDecelOverlay && (
                  <>
                    <span>
                      <i className={`${styles.swatch} ${styles.swatchLineNom}`} />
                      {t.chart3LegendNom}
                    </span>
                    <span>
                      <i className={`${styles.swatch} ${styles.swatchLineDeg}`} />
                      {t.chart3LegendDeg}
                    </span>
                  </>
                )}
              </div>
              <p className={styles.inspectMeta}>
                {inspectedPt
                  ? t.chart3InspectFmt
                      .replace('{tag}', inspectedPt.tag)
                      .replace('{x}', inspectedPt.x.toFixed(3))
                      .replace('{v}', inspectedPt.v.toFixed(3))
                      .replace('{t}', inspectedPt.t.toFixed(2))
                  : t.chart3InspectHint}
              </p>
              <div className={styles.dropStrip}>
                {t.dropStripText
                  .replace('{ms}', String(params.brakeDelayMs))
                  .replace('{m}', params.mRKg.toFixed(1))
                  .replace('{h}', (snap.brakeDrop.freeFallDropM * 1000).toFixed(2))
                  .replace('{v}', snap.brakeDrop.freeFallSpeedMps.toFixed(3))
                  .replace('{e}', snap.brakeDrop.kineticEnergyGainJ.toFixed(4))
                  .replace('{hint}', snap.brakeDrop.safeStopModeHint)}
              </div>
            </div>
          </div>
        </div>

        {/* Interactive 100 Hz E-Stop & Strict Reset Micro-Drill */}
        <section className={styles.drillCard} aria-label={t.drillHeading}>
          <div className={styles.drillHeader}>
            <h4 className={styles.panelTitle}>
              <ShieldAlert size={16} aria-hidden="true" />
              {t.drillHeading}
            </h4>
            <span
              className={`${styles.stateBadge} ${
                drill.state === STATE_ESTOP_LATCHED
                  ? styles.badgeDanger
                  : drill.state === STATE_SAFE_IDLE
                    ? styles.badgeWarn
                    : styles.badgeSuccess
              }`}
              role="status"
              aria-live="polite">
              {drill.state}
            </span>
          </div>
          <div className={styles.drillStatusRow}>
            <span>tick={drill.tick}</span>
            <span>t={drill.tS.toFixed(2)} s</span>
            <span>v_r={drill.vRobotMps.toFixed(3)} m/s</span>
            <span>estop_latched={String(drill.estopLatched)}</span>
            <span>reason={drill.estopReason || 'none'}</span>
          </div>
          <div className={styles.drillBtnRow}>
            <button
              type="button"
              className={`${styles.actionBtn} ${styles.actionDanger}`}
              onClick={handleDrillEstop}>
              {t.drillTriggerBtn}
            </button>
            <button type="button" className={styles.actionBtn} onClick={handleDrillStep5}>
              {t.drillStepBtn}
            </button>
            <button type="button" className={styles.actionBtn} onClick={handleDrillHalt}>
              {t.drillHaltBtn}
            </button>
            <button type="button" className={styles.actionBtn} onClick={handleDrillCruise}>
              {t.drillCruiseBtn}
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
              disabled={drill.state !== STATE_SAFE_IDLE || drill.estopLatched}
              onClick={handleDrillArm}>
              {t.drillArmBtn}
            </button>
            <button
              type="button"
              className={styles.actionBtn}
              onClick={() => resetDrill(params.mRKg, params.brakeDelayMs)}>
              <RotateCcw size={14} aria-hidden="true" />
              {t.drillRestartBtn}
            </button>
          </div>
          <div className={styles.ackRow}>
            <span className={styles.miniLabel}>{t.drillInvalidLabel}</span>
            {INVALID_ACK_SAMPLES.map(({label, value}) => (
              <button
                key={label}
                type="button"
                className={styles.ackChip}
                onClick={() => handleDrillInvalidAck(label, value)}>
                {label}
              </button>
            ))}
          </div>
          <ul className={styles.drillLog} aria-live="polite">
            {drill.events.map((ev, idx) => (
              <li key={`${ev.kind}-${idx}`}>{formatDrillEvent(ev)}</li>
            ))}
          </ul>
        </section>

        {/* Collapsible Live-Computed Reference Diagnostics */}
        <div className={styles.cardPanel}>
          <button
            type="button"
            className={styles.diagToggle}
            aria-expanded={diagOpen}
            aria-controls={diagPanelId}
            onClick={() => setDiagOpen(prev => !prev)}>
            <span>{t.diagTitle}</span>
            <span className={styles.diagToggleMeta}>
              {diagOpen ? t.diagHide : t.diagShow}
              {diagOpen ? (
                <ChevronUp size={15} aria-hidden="true" />
              ) : (
                <ChevronDown size={15} aria-hidden="true" />
              )}
            </span>
          </button>
          {diagOpen && (
            <div className={styles.diagBody} id={diagPanelId}>
              <p className={styles.diagSubhead}>{t.diagCasesHeading}</p>
              <div className={styles.tableScroll}>
                <table className={styles.diagTable}>
                  <thead>
                    <tr>
                      <th>case</th>
                      <th>m_R (kg)</th>
                      <th>m_H (kg)</th>
                      <th>mu (kg)</th>
                      <th>k_eff (N/m)</th>
                      <th>A_eff (cm²)</th>
                      <th>E_k (J)</th>
                      <th>F_max (N)</th>
                      <th>p_max (kPa)</th>
                      <th>v_max (m/s)</th>
                      <th>limit</th>
                      <th>safe</th>
                    </tr>
                  </thead>
                  <tbody>
                    {refs.clampingCases.map(row => (
                      <tr key={String(row.case)}>
                        <td>{String(row.case)}</td>
                        <td>{Number(row.m_r_kg).toFixed(1)}</td>
                        <td>{row.m_h_kg === null ? 'inf' : Number(row.m_h_kg).toFixed(1)}</td>
                        <td>{Number(row.reduced_mass_kg).toFixed(3)}</td>
                        <td>{Number(row.k_eff_n_per_m).toFixed(1)}</td>
                        <td>{(Number(row.effective_area_m2) * 1e4).toFixed(1)}</td>
                        <td>{Number(row.kinetic_energy_j).toFixed(3)}</td>
                        <td className={row.force_exceeded ? styles.valDanger : styles.valSafe}>
                          {Number(row.peak_force_n).toFixed(1)}
                        </td>
                        <td className={row.pressure_exceeded ? styles.valDanger : styles.valSafe}>
                          {(Number(row.peak_pressure_pa) / 1000).toFixed(1)}
                        </td>
                        <td>{Number(row.max_allowed_rel_speed_mps).toFixed(3)}</td>
                        <td>{String(row.limiting_factor)}</td>
                        <td className={row.safe ? styles.valSafe : styles.valDanger}>
                          {String(row.safe)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <p className={styles.diagSubhead}>{t.diagInertiaHeading}</p>
              <div className={styles.tableScroll}>
                <table className={styles.diagTable}>
                  <thead>
                    <tr>
                      <th>gear_ratio N</th>
                      <th>J_m (kg·m²)</th>
                      <th>J_ref (kg·m²)</th>
                      <th>r (m)</th>
                      <th>m_rot (kg)</th>
                      <th>ratio</th>
                    </tr>
                  </thead>
                  <tbody>
                    {refs.sensitivity.reflected_inertia.map((row, idx) => (
                      <tr key={String(row.gear_ratio)}>
                        <td>{row.gear_ratio}</td>
                        <td>{row.j_motor_kg_m2.toExponential(1)}</td>
                        <td>{row.j_ref_kg_m2.toFixed(4)}</td>
                        <td>{row.lever_arm_m.toFixed(2)}</td>
                        <td>{row.effective_mass_kg.toFixed(4)}</td>
                        <td>
                          {idx === 1
                            ? `${refs.sensitivity.reflected_inertia_ratio.toFixed(2)}x`
                            : '1.00x'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className={styles.tableScroll}>
                <table className={styles.diagTable}>
                  <thead>
                    <tr>
                      <th>k_r (N/m)</th>
                      <th>k_eff (N/m)</th>
                      <th>F_max (N)</th>
                      <th>v_max,F (m/s)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {refs.sensitivity.padding_sweep.map(row => (
                      <tr key={row.k_r_n_per_m === null ? 'inf' : String(row.k_r_n_per_m)}>
                        <td>
                          {row.k_r_n_per_m === null ? 'inf' : row.k_r_n_per_m.toFixed(0)}
                        </td>
                        <td>{row.k_eff_n_per_m.toFixed(1)}</td>
                        <td
                          className={
                            row.peak_force_n > DEFAULT_ROBOT_SAFETY_CONFIG.forceLimitN + 1e-12
                              ? styles.valDanger
                              : styles.valSafe
                          }>
                          {row.peak_force_n.toFixed(1)}
                        </td>
                        <td>{row.max_speed_force_mps.toFixed(3)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <p className={styles.diagSubhead}>{t.diagSsmHeading}</p>
              <div className={styles.tableScroll}>
                <table className={styles.diagTable}>
                  <thead>
                    <tr>
                      <th>T_r (s)</th>
                      <th>S_h (m)</th>
                      <th>S_r (m)</th>
                      <th>S_s (m)</th>
                      <th>S_p (m)</th>
                      <th>|v_inv - 0.80| (m/s)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {refs.sensitivity.ssm_reaction_sweep.map(row => (
                      <tr key={String(row.t_reaction_s)}>
                        <td>{row.t_reaction_s.toFixed(2)}</td>
                        <td>{row.s_h_m.toFixed(3)}</td>
                        <td>{row.s_r_m.toFixed(3)}</td>
                        <td>{row.s_s_m.toFixed(3)}</td>
                        <td>{row.s_p_m.toFixed(3)}</td>
                        <td>{fmt(row.inverse_err_mps, 16)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className={styles.inspectMeta}>
                force_limit={DEFAULT_ROBOT_SAFETY_CONFIG.forceLimitN.toFixed(1)} N · pressure_limit=
                {(DEFAULT_ROBOT_SAFETY_CONFIG.pressureLimitPa / 1000).toFixed(1)} kPa · k_H=
                {(DEFAULT_ROBOT_SAFETY_CONFIG.kHNPerM / 1000).toFixed(0)} kN/m · max_frame_age=
                {DEFAULT_SSM_PARAMS.maxFrameAgeS.toFixed(2)} s
              </p>
            </div>
          )}
        </div>
      </div>
    </figure>
  );
}
