import React, {useEffect, useId, useMemo, useRef, useState} from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  BarChart3,
  ChevronDown,
  ChevronUp,
  FastForward,
  Lock,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SkipForward,
  Sliders,
} from 'lucide-react';
import {asyncRuaLatencyPlaygroundText} from './messages';
import {
  INVALID_ACK_SAMPLES,
  PRESET_ORDER,
  PROFILE_ORDER,
  RUABENCH_TIMING_MODES,
  SIDE_EFFECT_IRREVERSIBLE,
  SIDE_EFFECT_READ_ONLY,
  SIDE_EFFECT_REVERSIBLE,
  SafetyInterlock,
  VERDICT_ESTOP_LATCHED,
  VERDICT_PREEMPTED_SAFE,
  VERDICT_UNKNOWN_STATE,
  createPresetParams,
  evaluatePlaygroundSnapshot,
  getDefaultSandboxReference,
  round6,
  sampleTraceAtWallTime,
  type PlaygroundParams,
  type PresetId,
  type ProfileName,
  type TimelineKeyNode,
  type TracePhase,
  type Verdict,
} from './simulation';
import styles from './styles.module.css';

// SVG Panel 1 geometry: Concurrent Timeline (top) + Coupled 1D Track (bottom)
const P1_W = 680;
const P1_H = 348;
const P1_PAD_L = 108;
const P1_PAD_R = 24;
const P1_PLOT_W = P1_W - P1_PAD_L - P1_PAD_R;

const TL_TOP = 26;
const TL_LANE_H = 32;
const TL_LANE_GAP = 14;
const TL_LANE_Y: Record<ProfileName, number> = {
  serial_blocking: TL_TOP,
  offloaded_serial: TL_TOP + TL_LANE_H + TL_LANE_GAP,
  flash_async_decoupled: TL_TOP + (TL_LANE_H + TL_LANE_GAP) * 2,
};
const TL_AXIS_Y = TL_TOP + (TL_LANE_H + TL_LANE_GAP) * 3 - 4;

const T1D_DIVIDER_Y = 188;
const T1D_HEAD_Y = 207;
const T1D_RAIL_Y: Record<ProfileName, number> = {
  serial_blocking: 238,
  offloaded_serial: 268,
  flash_async_decoupled: 298,
};
const T1D_AXIS_Y = 324;

// SVG Panel 2 geometry: Braking Distance / Overshoot (hazard) or 4-tier gamma drift (moving)
const P2_W = 680;
const P2_H_HAZARD = 240;
const P2_H_MOVING = 274;
const P2_PAD_L = 114;
const P2_PAD_R = 24;
const P2_PLOT_W = P2_W - P2_PAD_L - P2_PAD_R;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(Math.max(v, lo), hi);
}

/** Pure numeric formatter: NEVER appends units so templates never double-print units across locales. */
function fmtNum(v: number | null | undefined, digits = 3): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(digits);
}

function fmtSignedNum(v: number, digits = 2): string {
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

/** Estimates SVG pill badge width for 9px monospace labels across CJK (9.8px) and ASCII (5.8px). */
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
    let y = clamp(spec.rawY, minY + spec.h * 0.5 + 1, maxY - spec.h * 0.5 - 1);
    for (let attempt = 0; attempt < 10; attempt++) {
      const hit = placed.find(p => {
        const dx = Math.abs(x - p.x);
        const dy = Math.abs(y - p.y);
        return dx < (spec.w + p.w) * 0.5 + padGap && dy < (spec.h + p.h) * 0.5 + padGap;
      });
      if (!hit) break;
      const pushDown = hit.y + (hit.h + spec.h) * 0.5 + padGap;
      const pushUp = hit.y - (hit.h + spec.h) * 0.5 - padGap;
      if (pushDown <= maxY - spec.h * 0.5 - 1) {
        y = pushDown;
      } else if (pushUp >= minY + spec.h * 0.5 + 1) {
        y = pushUp;
      } else {
        y = clamp(pushDown, minY + spec.h * 0.5 + 1, maxY - spec.h * 0.5 - 1);
        break;
      }
    }
    placed.push({...spec, x, y});
  }
  return placed;
}

function phaseClassName(phase: TracePhase): string {
  switch (phase) {
    case 'agent_wait_idle':
      return styles.phaseWait;
    case 'sync_exec':
      return styles.phaseSyncExec;
    case 'primitive_dispatch':
      return styles.phaseDispatch;
    case 'async_micro_action':
      return styles.phaseAsyncMicro;
    case 'cruise':
      return styles.phaseCruise;
    case 'reaction_coast':
      return styles.phaseCoast;
    case 'braking':
      return styles.phaseBrake;
    default:
      return styles.phaseCoast;
  }
}

function puckClassName(profile: ProfileName): string {
  if (profile === 'serial_blocking') return styles.puckSerial;
  if (profile === 'offloaded_serial') return styles.puckOffload;
  return styles.puckAsync;
}

function verdictBadgeClass(verdict: Verdict): string {
  if (verdict === VERDICT_ESTOP_LATCHED) return styles.badgeDanger;
  if (verdict === VERDICT_UNKNOWN_STATE) return styles.badgeWarn;
  if (verdict === VERDICT_PREEMPTED_SAFE) return styles.badgeSuccess;
  return styles.badgeInfo;
}

function defaultCursorForPreset(preset: PresetId, tEndS: number): number {
  if (preset === 'serial_vs_async') return round6(Math.min(tEndS, 1.8));
  if (preset === 'stale_observation') return round6(Math.min(tEndS, 0.85));
  return round6(Math.min(tEndS, 0.95));
}

type DrillLogEntry =
  | {readonly kind: 'init'}
  | {readonly kind: 'contact'; readonly verdict: Verdict}
  | {readonly kind: 'estop'; readonly verdict: Verdict}
  | {readonly kind: 'resolve_ok'; readonly verdict: Verdict}
  | {readonly kind: 'resolve_reject'; readonly val: string}
  | {readonly kind: 'reset_accept'; readonly key: string; readonly verdict: Verdict}
  | {readonly kind: 'reset_reject'; readonly key: string; readonly val: string; readonly reason: string}
  | {readonly kind: 'replay_blocked'; readonly key: string}
  | {
      readonly kind: 'replay_rejected';
      readonly key: string;
      readonly reason: string;
      readonly verdict: Verdict;
    }
  | {readonly kind: 'replay_cached_accept'; readonly key: string; readonly verdict: Verdict};

interface DrillViewState {
  readonly verdict: Verdict;
  readonly estopLatched: boolean;
  readonly unknownState: boolean;
  readonly bypassCount: number;
  readonly allowRead: boolean;
  readonly allowReversible: boolean;
  readonly allowIrreversible: boolean;
  readonly ledgerKeys: readonly string[];
  readonly logs: readonly DrillLogEntry[];
}

function createInitialInterlock(): SafetyInterlock {
  const guard = new SafetyInterlock();
  guard.bypassStop('initial_estop_drill', {
    side_effect_class: SIDE_EFFECT_REVERSIBLE,
    latch_estop: true,
  });
  return guard;
}

function readDrillState(guard: SafetyInterlock, logs: readonly DrillLogEntry[]): DrillViewState {
  return {
    verdict: guard.verdict(),
    estopLatched: guard.estop_latched,
    unknownState: guard.unknown_state,
    bypassCount: guard.bypass_stop_count,
    allowRead: guard.allowAction(SIDE_EFFECT_READ_ONLY),
    allowReversible: guard.allowAction(SIDE_EFFECT_REVERSIBLE),
    allowIrreversible: guard.allowAction(SIDE_EFFECT_IRREVERSIBLE),
    ledgerKeys: guard.ledger_keys,
    logs,
  };
}

export default function AsyncRuaLatencyPlayground(): React.JSX.Element {
  const t = asyncRuaLatencyPlaygroundText();
  const baseId = useId().replace(/:/g, '');
  const diagPanelId = `${baseId}-diag-panel`;

  const [params, setParams] = useState<PlaygroundParams>(() =>
    createPresetParams('sudden_hazard_stop'),
  );
  const [cursorS, setCursorS] = useState<number>(0.95);
  const [playing, setPlaying] = useState<boolean>(false);
  const [inspectedNode, setInspectedNode] = useState<TimelineKeyNode | null>(null);
  const [inspectedBarProfile, setInspectedBarProfile] = useState<ProfileName | null>(null);
  const [diagOpen, setDiagOpen] = useState<boolean>(false);

  // Stateful SafetyInterlock micro-drill
  const interlockRef = useRef<SafetyInterlock | null>(null);
  if (interlockRef.current === null) {
    interlockRef.current = createInitialInterlock();
  }
  const [resetKeyInput, setResetKeyInput] = useState<string>('ok-1');
  const [drillState, setDrillState] = useState<DrillViewState>(() =>
    readDrillState(interlockRef.current!, [{kind: 'init'}]),
  );

  const snap = useMemo(() => evaluatePlaygroundSnapshot(params), [params]);
  const defaultRef = useMemo(() => getDefaultSandboxReference(), []);

  // Clamp cursorS if parameter edits shrink tEndS
  const safeCursorS = clamp(cursorS, 0, snap.tEndS);

  useEffect(() => {
    if (!playing) return;
    let rafId = 0;
    let lastTs = 0;
    const speedFactor = snap.tEndS > 5.0 ? 2.2 : 0.75;
    const step = (ts: number) => {
      if (lastTs === 0) lastTs = ts;
      const dtWall = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      setCursorS(prev => {
        const next = prev + dtWall * speedFactor;
        if (next >= snap.tEndS) {
          setPlaying(false);
          return snap.tEndS;
        }
        return round6(next);
      });
      rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [playing, snap.tEndS]);

  const selectPreset = (nextPreset: PresetId) => {
    setPlaying(false);
    const nextParams = createPresetParams(nextPreset);
    setParams(nextParams);
    setInspectedNode(null);
    setInspectedBarProfile(null);
    const nextSnap = evaluatePlaygroundSnapshot(nextParams);
    setCursorS(defaultCursorForPreset(nextPreset, nextSnap.tEndS));
  };

  const updateParam = <K extends keyof PlaygroundParams>(
    key: K,
    value: PlaygroundParams[K],
  ) => {
    setInspectedNode(null);
    setParams(prev => ({...prev, [key]: value}));
  };

  const handleTogglePlay = () => {
    if (!playing && safeCursorS >= snap.tEndS - 1e-4) {
      setCursorS(0);
    }
    setPlaying(prev => !prev);
  };

  const handleStep = () => {
    setPlaying(false);
    const stepS = snap.isMovingMode ? 0.1 : 0.05;
    setCursorS(prev => (prev >= snap.tEndS ? 0 : round6(Math.min(snap.tEndS, prev + stepS))));
  };

  const handleFastForward = () => {
    setPlaying(false);
    setCursorS(prev => round6(Math.min(snap.tEndS, prev + 0.25)));
  };

  // Instantaneous samples at safeCursorS for all 3 architectures
  const instantSamples = useMemo(() => {
    const out = {} as Record<ProfileName, ReturnType<typeof sampleTraceAtWallTime>>;
    for (const pname of PROFILE_ORDER) {
      const trace = snap.isMovingMode
        ? snap.movingByProfile[pname].trace
        : snap.hazardByProfile[pname].trace;
      out[pname] = sampleTraceAtWallTime(trace, safeCursorS, pname, snap.isMovingMode, snap.cfg);
    }
    return out;
  }, [snap, safeCursorS]);

  // Top-level status badge
  const asyncHazard = snap.hazardByProfile.flash_async_decoupled;
  const topBadge = (() => {
    if (snap.isMovingMode && params.gamma === 0) {
      return {label: t.badgeOfflineIllusion, cls: styles.badgeWarn, icon: 'warn' as const};
    }
    if (snap.frameAgeStale) {
      return {label: t.badgeFailClosed, cls: styles.badgeWarn, icon: 'warn' as const};
    }
    if (asyncHazard.summary.hazard_violated || !asyncHazard.marginCheck.all_ok) {
      return {label: t.badgeAsyncViolated, cls: styles.badgeDanger, icon: 'danger' as const};
    }
    return {label: t.badgeSafeAsync, cls: styles.badgeSuccess, icon: 'ok' as const};
  })();

  // =========================================================================
  // Panel 1 coordinate helpers & dynamic pills
  // =========================================================================
  const sxTime = (tS: number) =>
    P1_PAD_L + clamp(tS / Math.max(0.01, snap.tEndS), 0, 1) * P1_PLOT_W;
  const sxPos = (xM: number) =>
    P1_PAD_L + clamp(xM / Math.max(0.1, snap.xMaxM), 0, 1) * P1_PLOT_W;

  const handlePanel1Click = (event: React.MouseEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((event.clientX - rect.left) / rect.width) * P1_W;
    const svgY = ((event.clientY - rect.top) / rect.height) * P1_H;
    if (svgY > T1D_DIVIDER_Y || svgX < P1_PAD_L || svgX > P1_W - P1_PAD_R) return;
    const nextT = ((svgX - P1_PAD_L) / P1_PLOT_W) * snap.tEndS;
    setPlaying(false);
    setCursorS(round6(clamp(nextT, 0, snap.tEndS)));
  };

  const p1TimeTicks = [0, 0.25, 0.5, 0.75, 1].map(f => round6(f * snap.tEndS));
  const p1PosTicks = [0, 0.25, 0.5, 0.75, 1].map(f => round6(f * snap.xMaxM));

  const qsPreemptNode = snap.keyNodes.find(
    n => n.profile === 'flash_async_decoupled' && n.kind === 'spotter_preempt',
  );

  const p1TimelinePills = useMemo(() => {
    if (snap.isMovingMode) return [];
    const specs: PillSpec[] = [
      {
        id: 'hazard-trigger',
        label: t.panel1HazardTag,
        rawX: sxTime(snap.cfg.hazard_trigger_s),
        rawY: 13,
        w: estimateSvgPillWidth(t.panel1HazardTag),
        h: 17,
        bgCls: styles.pillBgDanger,
        textCls: styles.pillTextDanger,
      },
    ];
    if (qsPreemptNode) {
      const lbl = fillTpl(t.panel1QsTag, {val: fmtNum(qsPreemptNode.tS, 2)});
      const w = estimateSvgPillWidth(lbl);
      const stopNode = snap.keyNodes.find(
        n => n.profile === 'flash_async_decoupled' && n.kind === 'standstill',
      );
      const anchorT = stopNode ? stopNode.tS : qsPreemptNode.tS;
      const rightX = sxTime(anchorT) + w * 0.5 + 14;
      const leftX = sxTime(qsPreemptNode.tS) - w * 0.5 - 12;
      const rawX = rightX + w * 0.5 <= P1_W - P1_PAD_R - 2 ? rightX : leftX;
      specs.push({
        id: 'qs-preempt',
        label: lbl,
        rawX,
        rawY: TL_LANE_Y.flash_async_decoupled + TL_LANE_H * 0.5,
        w,
        h: 17,
        bgCls: snap.frameAgeStale ? styles.pillBgWarn : styles.pillBgSuccess,
        textCls: snap.frameAgeStale ? styles.pillTextWarn : styles.pillTextSuccess,
      });
    }
    return placePillsNonOverlapping(specs, P1_PAD_L, P1_W - P1_PAD_R, 3, TL_AXIS_Y - 12);
  }, [snap, qsPreemptNode, t]);

  const p1TrackPills = useMemo(() => {
    const specs: PillSpec[] = [];
    if (snap.isMovingMode) {
      specs.push({
        id: 'exit-wall',
        label: t.panel1ExitWallTag,
        rawX: sxPos(snap.cfg.target_exit_m),
        rawY: 222,
        w: estimateSvgPillWidth(t.panel1ExitWallTag),
        h: 16,
        bgCls: styles.pillBgDanger,
        textCls: styles.pillTextDanger,
      });
    } else {
      const wallW = estimateSvgPillWidth(t.panel1HazardWallTag);
      const wallRawX = sxPos(snap.cfg.hazard_x_m);
      const wallClampedX = clampPillCenterX(wallRawX, wallW, P1_PAD_L, P1_W - P1_PAD_R);
      specs.push({
        id: 'hazard-wall',
        label: t.panel1HazardWallTag,
        rawX: wallClampedX,
        rawY: 222,
        w: wallW,
        h: 16,
        bgCls: styles.pillBgDanger,
        textCls: styles.pillTextDanger,
      });
      const zoneW = estimateSvgPillWidth(t.panel1OvershootZoneTag);
      const zoneCenterX = (wallRawX + (P1_W - P1_PAD_R)) * 0.5;
      const zoneClampedX = clampPillCenterX(zoneCenterX, zoneW, P1_PAD_L, P1_W - P1_PAD_R);
      if (zoneClampedX - zoneW * 0.5 > wallClampedX + wallW * 0.5 + 8) {
        specs.push({
          id: 'overshoot-zone',
          label: t.panel1OvershootZoneTag,
          rawX: zoneClampedX,
          rawY: 222,
          w: zoneW,
          h: 16,
          bgCls: styles.pillBgDanger,
          textCls: styles.pillTextDanger,
        });
      }
    }
    return placePillsNonOverlapping(specs, P1_PAD_L, P1_W - P1_PAD_R, T1D_HEAD_Y + 6, T1D_AXIS_Y - 8);
  }, [snap, t]);

  // =========================================================================
  // Panel 2 geometry & dynamic pills
  // =========================================================================
  const hazardScaleMaxM = useMemo(() => {
    let m = 0.55;
    for (const pname of PROFILE_ORDER) {
      m = Math.max(m, snap.hazardByProfile[pname].summary.x_stop_m * 1.15);
    }
    return Math.max(m, snap.cfg.hazard_x_m + 0.25);
  }, [snap]);

  const sxHazBar = (xM: number) =>
    P2_PAD_L + clamp(xM / hazardScaleMaxM, 0, 1) * P2_PLOT_W;

  const p2HazardPills = useMemo(() => {
    if (snap.isMovingMode) return [];
    const specs: PillSpec[] = [
      {
        id: 'p2-wall',
        label: t.panel1HazardWallTag,
        rawX: sxHazBar(snap.cfg.hazard_x_m),
        rawY: 16,
        w: estimateSvgPillWidth(t.panel1HazardWallTag),
        h: 17,
        bgCls: styles.pillBgDanger,
        textCls: styles.pillTextDanger,
      },
    ];
    PROFILE_ORDER.forEach((pname, idx) => {
      const h = snap.hazardByProfile[pname].summary;
      const rowY = 56 + idx * 54;
      const lbl = h.hazard_violated
        ? fillTpl(t.panel2PillOvershootFmt, {ov: fmtNum(h.overshoot_m, 3)})
        : fillTpl(t.panel2PillSafeFmt, {d: fmtNum(h.stopping_distance_m, 3)});
      const w = estimateSvgPillWidth(lbl);
      const tipX = sxHazBar(h.x_stop_m);
      const placeLeft = tipX + w + 14 > P2_W - P2_PAD_R;
      specs.push({
        id: `p2-bar-${pname}`,
        label: lbl,
        rawX: placeLeft ? tipX - w * 0.5 - 12 : tipX + w * 0.5 + 12,
        rawY: rowY + 12,
        w,
        h: 17,
        bgCls: h.hazard_violated ? styles.pillBgDanger : styles.pillBgSuccess,
        textCls: h.hazard_violated ? styles.pillTextDanger : styles.pillTextSuccess,
      });
    });
    return placePillsNonOverlapping(specs, P2_PAD_L, P2_W - P2_PAD_R, 4, P2_H_HAZARD - 26);
  }, [snap, hazardScaleMaxM, t]);

  const driftScaleMaxS = useMemo(() => {
    let m = 1.0;
    for (const row of snap.gammaSweep) {
      for (const pname of PROFILE_ORDER) {
        m = Math.max(m, row.runs[pname].idle_sim_drift_s * 1.18);
      }
    }
    return m;
  }, [snap.gammaSweep]);

  const sxDrift = (dS: number) => P2_PAD_L + clamp(dS / driftScaleMaxS, 0, 1) * P2_PLOT_W;

  const p2MovingPills = useMemo(() => {
    if (!snap.isMovingMode) return [];
    const specs: PillSpec[] = [];
    snap.gammaSweep.forEach((row, idx) => {
      const baseY = 24 + idx * 58;
      const sb = row.runs.serial_blocking;
      const sbLbl = sb.target_escaped
        ? fillTpl(t.panel2PillEscapedFmt, {val: fmtNum(sb.idle_sim_drift_s, 2)})
        : fillTpl(t.secondsFmt, {val: fmtNum(sb.idle_sim_drift_s, 2)});
      const sbW = estimateSvgPillWidth(sbLbl);
      const sbTip = sxDrift(sb.idle_sim_drift_s);
      specs.push({
        id: `drift-sb-${row.mode}`,
        label: sbLbl,
        rawX: sbTip + sbW + 10 > P2_W - P2_PAD_R ? sbTip - sbW * 0.5 - 8 : sbTip + sbW * 0.5 + 8,
        rawY: baseY + 10,
        w: sbW,
        h: 15,
        bgCls: sb.target_escaped ? styles.pillBgDanger : styles.pillBgWarn,
        textCls: sb.target_escaped ? styles.pillTextDanger : styles.pillTextWarn,
      });

      const fl = row.runs.flash_async_decoupled;
      const flLbl = fillTpl(t.secondsFmt, {val: fmtNum(fl.idle_sim_drift_s, 2)});
      const flW = estimateSvgPillWidth(flLbl);
      const flTip = sxDrift(fl.idle_sim_drift_s);
      specs.push({
        id: `drift-fl-${row.mode}`,
        label: flLbl,
        rawX: flTip + flW * 0.5 + 8,
        rawY: baseY + 38,
        w: flW,
        h: 15,
        bgCls: styles.pillBgSuccess,
        textCls: styles.pillTextSuccess,
      });
    });
    return placePillsNonOverlapping(specs, P2_PAD_L, P2_W - P2_PAD_R, 10, P2_H_MOVING - 26);
  }, [snap.isMovingMode, snap.gammaSweep, driftScaleMaxS, t]);

  // =========================================================================
  // SafetyInterlock Micro-Drill handlers
  // =========================================================================
  const pushDrillLog = (guard: SafetyInterlock, entry: DrillLogEntry) => {
    setDrillState(prev => readDrillState(guard, [entry, ...prev.logs].slice(0, 6)));
  };

  const handleDrillContactStop = () => {
    const guard = interlockRef.current!;
    const v = guard.bypassStop('contact_preempt', {
      side_effect_class: SIDE_EFFECT_IRREVERSIBLE,
      latch_estop: false,
    });
    pushDrillLog(guard, {kind: 'contact', verdict: v});
  };

  const handleDrillLatchEstop = () => {
    const guard = interlockRef.current!;
    const v = guard.bypassStop('hard_estop_fault', {
      side_effect_class: SIDE_EFFECT_REVERSIBLE,
      latch_estop: true,
    });
    pushDrillLog(guard, {kind: 'estop', verdict: v});
  };

  const handleDrillResolve = (val: unknown, valLabel: string) => {
    const guard = interlockRef.current!;
    const ok = guard.resolveUnknownState(val);
    if (ok) {
      pushDrillLog(guard, {kind: 'resolve_ok', verdict: guard.verdict()});
    } else {
      pushDrillLog(guard, {kind: 'resolve_reject', val: valLabel});
    }
  };

  const handleDrillResetWithAck = (
    ackValue: unknown,
    ackLabel: string,
    keyOverride?: string,
  ) => {
    const guard = interlockRef.current!;
    const cleanKey = (keyOverride ?? resetKeyInput).trim() || 'ok-1';
    const receipt = guard.resetEstop({
      idempotency_key: cleanKey,
      operator_ack: ackValue,
      faults_cleared: true,
    });
    if (receipt.replayed) {
      if (receipt.accepted && guard.estop_latched) {
        pushDrillLog(guard, {kind: 'replay_blocked', key: cleanKey});
      } else if (receipt.accepted) {
        pushDrillLog(guard, {
          kind: 'replay_cached_accept',
          key: cleanKey,
          verdict: guard.verdict(),
        });
      } else {
        pushDrillLog(guard, {
          kind: 'replay_rejected',
          key: cleanKey,
          reason: receipt.reason,
          verdict: guard.verdict(),
        });
      }
    } else if (receipt.accepted) {
      pushDrillLog(guard, {
        kind: 'reset_accept',
        key: cleanKey,
        verdict: receipt.verdict_after,
      });
    } else {
      pushDrillLog(guard, {
        kind: 'reset_reject',
        key: cleanKey,
        val: ackLabel,
        reason: receipt.reason,
      });
    }
  };

  const handleDrillReplayDemo = () => {
    const guard = interlockRef.current!;
    const key = resetKeyInput.trim() || 'ok-1';
    if (!guard.ledger_keys.includes(key)) {
      if (!guard.estop_latched) {
        guard.bypassStop('fault_1_for_demo', {
          side_effect_class: SIDE_EFFECT_REVERSIBLE,
          latch_estop: true,
        });
      }
      guard.resetEstop({idempotency_key: key, operator_ack: true, faults_cleared: true});
    }
    guard.bypassStop('fault_2_after_reset', {
      side_effect_class: SIDE_EFFECT_REVERSIBLE,
      latch_estop: true,
    });
    const replayed = guard.resetEstop({
      idempotency_key: key,
      operator_ack: true,
      faults_cleared: true,
    });
    if (replayed.replayed && replayed.accepted && guard.estop_latched) {
      pushDrillLog(guard, {kind: 'replay_blocked', key});
    } else if (replayed.replayed && !replayed.accepted) {
      pushDrillLog(guard, {
        kind: 'replay_rejected',
        key,
        reason: replayed.reason,
        verdict: guard.verdict(),
      });
    }
  };

  const handleDrillRestart = () => {
    const nextGuard = createInitialInterlock();
    interlockRef.current = nextGuard;
    setResetKeyInput('ok-1');
    setDrillState(readDrillState(nextGuard, [{kind: 'init'}]));
  };

  const formatDrillLog = (entry: DrillLogEntry): string => {
    switch (entry.kind) {
      case 'init':
        return t.drillLogInit;
      case 'contact':
        return fillTpl(t.drillLogContact, {verdict: entry.verdict});
      case 'estop':
        return fillTpl(t.drillLogEstop, {verdict: entry.verdict});
      case 'resolve_ok':
        return fillTpl(t.drillLogResolveOk, {verdict: entry.verdict});
      case 'resolve_reject':
        return fillTpl(t.drillLogResolveReject, {val: entry.val});
      case 'reset_accept':
        return fillTpl(t.drillLogResetAccept, {key: entry.key, verdict: entry.verdict});
      case 'reset_reject':
        return fillTpl(t.drillLogResetReject, {
          key: entry.key,
          val: entry.val,
          reason: entry.reason,
        });
      case 'replay_blocked':
        return fillTpl(t.drillLogReplayBlocked, {key: entry.key});
      case 'replay_rejected':
        return fillTpl(t.drillLogReplayRejected, {
          key: entry.key,
          reason: entry.reason,
          verdict: entry.verdict,
        });
      case 'replay_cached_accept':
        return fillTpl(t.drillLogReplayCachedAccept, {
          key: entry.key,
          verdict: entry.verdict,
        });
    }
  };

  const faultInputLabel = (caseName: string): string => {
    if (caseName === 'stale_frame') return t.faultInputStale;
    if (caseName === 'missing_stamp') return t.faultInputMissing;
    if (caseName === 'future_stamp') return t.faultInputFuture;
    return t.faultInputTimeout;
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
          <span className={`${styles.stateBadge} ${topBadge.cls}`} role="status" aria-live="polite">
            {topBadge.icon === 'danger' ? (
              <AlertOctagon size={15} aria-hidden="true" />
            ) : topBadge.icon === 'warn' ? (
              <AlertTriangle size={15} aria-hidden="true" />
            ) : (
              <ShieldCheck size={15} aria-hidden="true" />
            )}
            {topBadge.label}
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
              onClick={() => selectPreset(params.preset)}>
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
                aria-pressed={params.preset === id}
                onClick={() => selectPreset(id)}>
                {t.presets[id]}
              </button>
            ))}
          </div>
          <p className={styles.presetHint}>{t.presetHints[params.preset]}</p>

          {/* Transport + synchronized timeline scrubber */}
          <div className={styles.transportBar}>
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
                {playing ? t.transportPause : t.transportPlay}
              </button>
              <button type="button" className={styles.actionBtn} onClick={handleStep}>
                <SkipForward size={15} aria-hidden="true" />
                {t.transportStep}
              </button>
              <button type="button" className={styles.actionBtn} onClick={handleFastForward}>
                <FastForward size={15} aria-hidden="true" />
                {t.transportFastForward}
              </button>
            </div>
            <div className={styles.scrubWrap}>
              <label htmlFor={`${baseId}-scrub`}>{t.transportScrubLabel}</label>
              <input
                id={`${baseId}-scrub`}
                type="range"
                min={0}
                max={snap.tEndS}
                step={0.01}
                value={safeCursorS}
                onChange={e => {
                  setPlaying(false);
                  setCursorS(Number(e.target.value));
                }}
              />
              <span className={styles.scrubReadout}>
                {fillTpl(t.transportCursorFmt, {
                  cur: fmtNum(safeCursorS, 2),
                  end: fmtNum(snap.tEndS, 2),
                })}
              </span>
            </div>
          </div>
        </section>

        {/* Main 2-column Workspace */}
        <div className={styles.workspaceGrid}>
          {/* Left Controls Column */}
          <div className={styles.controlsCol}>
            <h4 className={styles.panelTitle}>
              <Sliders size={15} aria-hidden="true" />
              {t.paramsHeading}
            </h4>

            <div className={styles.controlGroup}>
              <span className={styles.miniLabel}>{t.gammaLabel}</span>
              <div className={styles.gammaGrid} role="group" aria-label={t.gammaLabel}>
                {RUABENCH_TIMING_MODES.map(([modeName, gammaVal]) => (
                  <button
                    key={modeName}
                    type="button"
                    className={styles.segBtn}
                    aria-pressed={Math.abs(params.gamma - gammaVal) < 1e-9}
                    onClick={() => updateParam('gamma', gammaVal)}>
                    {t.timingModes[modeName]}
                  </button>
                ))}
              </div>
              <p className={styles.fieldHint}>{t.gammaHint}</p>
            </div>

            <div className={styles.sliderList}>
              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-scale`}>{t.inferenceScaleLabel}</label>
                  <span className={styles.sliderValue}>
                    {fillTpl(t.inferenceScaleValueFmt, {val: fmtNum(params.inferenceScale, 2)})}
                  </span>
                </div>
                <input
                  id={`${baseId}-scale`}
                  type="range"
                  min={0.5}
                  max={2.0}
                  step={0.05}
                  value={params.inferenceScale}
                  onChange={e => updateParam('inferenceScale', Number(e.target.value))}
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-jitter`}>{t.plannerJitterLabel}</label>
                  <span
                    className={`${styles.sliderValue} ${
                      params.plannerJitterS > 0 ? styles.valWarn : ''
                    }`}>
                    {fillTpl(t.secondsFmt, {val: fmtNum(params.plannerJitterS, 2)})}
                  </span>
                </div>
                <input
                  id={`${baseId}-jitter`}
                  type="range"
                  min={0.0}
                  max={2.0}
                  step={0.05}
                  value={params.plannerJitterS}
                  onChange={e => updateParam('plannerJitterS', Number(e.target.value))}
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-maxage`}>{t.maxFrameAgeLabel}</label>
                  <span className={styles.sliderValue}>
                    {fillTpl(t.secondsFmt, {val: fmtNum(params.maxFrameAgeS, 2)})}
                  </span>
                </div>
                <input
                  id={`${baseId}-maxage`}
                  type="range"
                  min={0.05}
                  max={0.5}
                  step={0.01}
                  value={params.maxFrameAgeS}
                  onChange={e => updateParam('maxFrameAgeS', Number(e.target.value))}
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <label htmlFor={`${baseId}-injage`}>{t.injectedFrameAgeLabel}</label>
                  <span
                    className={`${styles.sliderValue} ${
                      snap.frameAgeStale ? styles.valDanger : styles.valSafe
                    }`}>
                    {fillTpl(t.secondsFmt, {val: fmtNum(params.injectedFrameAgeS, 2)})}
                  </span>
                </div>
                <input
                  id={`${baseId}-injage`}
                  type="range"
                  min={0.0}
                  max={0.45}
                  step={0.01}
                  value={params.injectedFrameAgeS}
                  onChange={e => updateParam('injectedFrameAgeS', Number(e.target.value))}
                />
              </div>
            </div>

            {/* Real-time echo box: T_wall^agent, d_stop, and frame-age delta */}
            <div className={styles.echoBox}>
              <p className={styles.echoTitle}>{t.echoHeading}</p>
              <div className={styles.echoRows}>
                {PROFILE_ORDER.map(pname => {
                  const prof = snap.profiles[pname];
                  const haz = snap.hazardByProfile[pname].summary;
                  const tWallAgent = prof.agent_wait_s + params.plannerJitterS;
                  return (
                    <div key={pname} className={styles.echoRow}>
                      <span className={styles.echoArchName}>{t.archLine1[pname]}</span>
                      <span>
                        {t.echoTwallLabel}={fillTpl(t.secondsFmt, {val: fmtNum(tWallAgent, 2)})} ·{' '}
                        {t.echoDstopLabel}={fillTpl(t.metersFmt, {val: fmtNum(haz.stopping_distance_m, 3)})}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className={styles.echoDeltaRow}>
                <span>
                  {t.echoFrameDeltaLabel}:{' '}
                  {fillTpl(t.secondsFmt, {val: fmtSignedNum(snap.frameAgeDeltaS, 2)})}
                </span>
                <span
                  className={`${styles.echoDeltaPill} ${
                    snap.frameAgeStale ? styles.badgeDanger : styles.badgeSuccess
                  }`}>
                  {snap.frameAgeStale ? t.echoFrameStale : t.echoFramePass}
                </span>
              </div>
            </div>
          </div>

          {/* Right Visualization Column */}
          <div className={styles.viewportCol}>
            {/* PANEL 1: Concurrent Timeline Tracks + Coupled 1D Physical Workspace */}
            <div className={styles.chartBlock}>
              <div className={styles.chartHeader}>
                <h4 className={styles.panelTitle}>
                  <Activity size={15} aria-hidden="true" />
                  {t.panel1Heading}
                </h4>
                <span className={styles.tagPill}>
                  {snap.isMovingMode ? t.panel1BadgeMoving : t.panel1BadgeHazard}
                </span>
              </div>

              <div className={styles.svgFrame}>
                <svg
                  className={styles.sceneSvg}
                  viewBox={`0 0 ${P1_W} ${P1_H}`}
                  role="group"
                  aria-label={t.panel1Aria}
                  onClick={handlePanel1Click}>
                  <defs>
                    <pattern
                      id={`${baseId}-hatch-danger`}
                      width="7"
                      height="7"
                      patternTransform="rotate(45 0 0)"
                      patternUnits="userSpaceOnUse">
                      <line x1="0" y1="0" x2="0" y2="7" className={styles.hatchLineDanger} />
                    </pattern>
                    <pattern
                      id={`${baseId}-hatch-warn`}
                      width="6"
                      height="6"
                      patternTransform="rotate(-45 0 0)"
                      patternUnits="userSpaceOnUse">
                      <line x1="0" y1="0" x2="0" y2="6" className={styles.hatchLineWarn} />
                    </pattern>
                  </defs>

                  {/* Timeline vertical grid */}
                  {p1TimeTicks.map((sec, idx) => (
                    <g key={`tl-tick-${idx}`}>
                      <line
                        x1={sxTime(sec)}
                        y1={TL_TOP - 4}
                        x2={sxTime(sec)}
                        y2={TL_AXIS_Y - 12}
                        className={styles.gridLine}
                      />
                      <text
                        x={sxTime(sec)}
                        y={TL_AXIS_Y}
                        textAnchor="middle"
                        className={styles.axisLabel}>
                        {fmtNum(sec, 2)}s
                      </text>
                    </g>
                  ))}

                  {/* 3 Architecture Timeline Lanes */}
                  {PROFILE_ORDER.map(pname => {
                    const y = TL_LANE_Y[pname];
                    const segs = snap.timelineSegments[pname];
                    return (
                      <g key={`lane-${pname}`}>
                        <text x={P1_PAD_L - 10} y={y + 13} textAnchor="end" className={styles.svgArchPrimary}>
                          {t.archLine1[pname]}
                        </text>
                        <text x={P1_PAD_L - 10} y={y + 25} textAnchor="end" className={styles.svgArchSub}>
                          {t.archLine2[pname]}
                        </text>
                        <rect
                          x={P1_PAD_L}
                          y={y}
                          width={P1_PLOT_W}
                          height={TL_LANE_H}
                          rx={5}
                          className={styles.laneBg}
                        />
                        {segs.map((seg, idx) => {
                          const x1 = sxTime(seg.t0);
                          const x2 = sxTime(seg.t1);
                          const w = Math.max(2, x2 - x1);
                          return (
                            <g key={`seg-${pname}-${idx}`}>
                              <rect
                                x={x1}
                                y={y + 4}
                                width={w}
                                height={TL_LANE_H - 8}
                                rx={3}
                                className={phaseClassName(seg.phase)}
                              />
                              {seg.phase === 'agent_wait_idle' && (
                                <rect
                                  x={x1}
                                  y={y + 4}
                                  width={w}
                                  height={TL_LANE_H - 8}
                                  rx={3}
                                  fill={`url(#${baseId}-hatch-warn)`}
                                />
                              )}
                            </g>
                          );
                        })}
                      </g>
                    );
                  })}

                  {/* Vertical t = 0.50 s hazard trigger line */}
                  {!snap.isMovingMode && (
                    <line
                      x1={sxTime(snap.cfg.hazard_trigger_s)}
                      y1={TL_TOP - 4}
                      x2={sxTime(snap.cfg.hazard_trigger_s)}
                      y2={TL_AXIS_Y - 12}
                      className={styles.hazardLine}
                    />
                  )}

                  {/* Synchronized Playhead */}
                  <line
                    x1={sxTime(safeCursorS)}
                    y1={TL_TOP - 6}
                    x2={sxTime(safeCursorS)}
                    y2={TL_AXIS_Y - 10}
                    className={styles.cursorLine}
                  />

                  {/* Keyboard-focusable key event nodes */}
                  {snap.keyNodes.map(node => {
                    const cx = sxTime(node.tS);
                    const cy = TL_LANE_Y[node.profile] + TL_LANE_H * 0.5;
                    const cls =
                      node.kind === 'spotter_preempt' || node.kind === 'intercept'
                        ? styles.markerSuccess
                        : node.kind === 'escaped'
                          ? styles.markerDanger
                          : node.kind === 'brake_start'
                            ? styles.markerWarn
                            : styles.markerInfo;
                    const ariaLbl = fillTpl(t.panel1KeyNodeAriaFmt, {
                      arch: t.archNames[node.profile],
                      kind: t.panel1NodeKinds[node.kind],
                      t: fmtNum(node.tS, 2),
                      x: fmtNum(node.xEeM, 3),
                      verdict: node.verdict,
                    });
                    const activateNode = (e: React.SyntheticEvent) => {
                      e.stopPropagation();
                      setPlaying(false);
                      setCursorS(node.tS);
                      setInspectedNode(node);
                    };
                    return (
                      <g
                        key={node.id}
                        role="button"
                        tabIndex={0}
                        aria-label={ariaLbl}
                        className={styles.markerHit}
                        onClick={activateNode}
                        onFocus={() => setInspectedNode(node)}
                        onKeyDown={e => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            activateNode(e);
                          }
                        }}>
                        <circle cx={cx} cy={cy} r={10} fill="transparent" />
                        <circle cx={cx} cy={cy} r={8.5} className={styles.markerFocus} />
                        <circle cx={cx} cy={cy} r={5} className={cls} />
                      </g>
                    );
                  })}

                  {/* Non-overlapping opaque pills on timeline */}
                  {p1TimelinePills.map(p => (
                    <g key={p.id}>
                      <rect
                        x={p.x - p.w * 0.5}
                        y={p.y - p.h * 0.5}
                        width={p.w}
                        height={p.h}
                        rx={4}
                        className={p.bgCls}
                      />
                      <text x={p.x} y={p.y + 3} textAnchor="middle" className={p.textCls}>
                        {p.label}
                      </text>
                    </g>
                  ))}

                  {/* Divider between Timeline and Coupled 1D Track */}
                  <line x1={12} y1={T1D_DIVIDER_Y} x2={P1_W - 12} y2={T1D_DIVIDER_Y} className={styles.dividerLine} />
                  <text x={P1_PAD_L} y={T1D_HEAD_Y} className={styles.svgBandTitle}>
                    {snap.isMovingMode ? t.panel1Track1dHeadingMoving : t.panel1Track1dHeadingHazard}
                  </text>

                  {/* Danger / Escape hatched zone on 1D track */}
                  {(() => {
                    const wallX = sxPos(
                      snap.isMovingMode ? snap.cfg.target_exit_m : snap.cfg.hazard_x_m,
                    );
                    const zoneW = Math.max(0, P1_W - P1_PAD_R - wallX);
                    return (
                      <g>
                        <rect
                          x={wallX}
                          y={216}
                          width={zoneW}
                          height={94}
                          className={styles.hazardZoneRect}
                        />
                        <rect
                          x={wallX}
                          y={216}
                          width={zoneW}
                          height={94}
                          fill={`url(#${baseId}-hatch-danger)`}
                        />
                        <line x1={wallX} y1={216} x2={wallX} y2={310} className={styles.hazardLine} />
                      </g>
                    );
                  })()}

                  {/* 1D position grid ticks */}
                  {p1PosTicks.map((xm, idx) => (
                    <g key={`x-tick-${idx}`}>
                      <line
                        x1={sxPos(xm)}
                        y1={216}
                        x2={sxPos(xm)}
                        y2={310}
                        className={styles.gridLine}
                      />
                      <text
                        x={sxPos(xm)}
                        y={T1D_AXIS_Y}
                        textAnchor="middle"
                        className={styles.axisLabel}>
                        {fmtNum(xm, 2)}m
                      </text>
                    </g>
                  ))}

                  {/* 3 Coupled 1D Rails */}
                  {PROFILE_ORDER.map(pname => {
                    const ry = T1D_RAIL_Y[pname];
                    const inst = instantSamples[pname];
                    const eeX = sxPos(inst.x_ee_m);
                    return (
                      <g key={`rail-${pname}`}>
                        <text x={P1_PAD_L - 10} y={ry + 3} textAnchor="end" className={styles.svgArchPrimary}>
                          {t.archLine1[pname]}
                        </text>
                        <line x1={P1_PAD_L} y1={ry} x2={P1_W - P1_PAD_R} y2={ry} className={styles.railLine} />
                        {snap.isMovingMode ? (
                          <>
                            {/* Tolerance band around target */}
                            {(() => {
                              const tx1 = sxPos(Math.max(0, inst.x_ref_m - snap.cfg.intercept_tol_m));
                              const tx2 = sxPos(Math.min(snap.xMaxM, inst.x_ref_m + snap.cfg.intercept_tol_m));
                              const tCenter = sxPos(inst.x_ref_m);
                              return (
                                <>
                                  <rect
                                    x={tx1}
                                    y={ry - 7}
                                    width={Math.max(4, tx2 - tx1)}
                                    height={14}
                                    rx={3}
                                    className={styles.tolBand}
                                  />
                                  <polygon
                                    points={`${tCenter},${ry - 6} ${tCenter + 6},${ry} ${tCenter},${ry + 6} ${tCenter - 6},${ry}`}
                                    className={styles.targetDiamond}
                                  />
                                </>
                              );
                            })()}
                            <circle cx={eeX} cy={ry} r={5.5} className={puckClassName(pname)} />
                          </>
                        ) : (
                          <>
                            {/* Travelled hazard segments up to cursorS */}
                            {(() => {
                              const h = snap.hazardByProfile[pname].summary;
                              const xHaz = Math.min(inst.x_ee_m, h.x_at_hazard_m);
                              const xBrakeStart = Math.min(
                                inst.x_ee_m,
                                h.x_at_hazard_m + h.reaction_distance_m,
                              );
                              const xEnd = inst.x_ee_m;
                              const ghostStopX = sxPos(h.x_stop_m);
                              return (
                                <>
                                  <rect
                                    x={sxPos(0)}
                                    y={ry - 4}
                                    width={Math.max(0, sxPos(xHaz) - sxPos(0))}
                                    height={8}
                                    rx={2}
                                    className={styles.phaseCruise}
                                  />
                                  {xBrakeStart > xHaz && (
                                    <rect
                                      x={sxPos(xHaz)}
                                      y={ry - 4}
                                      width={Math.max(0, sxPos(xBrakeStart) - sxPos(xHaz))}
                                      height={8}
                                      className={styles.phaseCoast}
                                    />
                                  )}
                                  {xEnd > xBrakeStart && (
                                    <rect
                                      x={sxPos(xBrakeStart)}
                                      y={ry - 4}
                                      width={Math.max(0, sxPos(xEnd) - sxPos(xBrakeStart))}
                                      height={8}
                                      className={styles.phaseBrake}
                                    />
                                  )}
                                  <line
                                    x1={ghostStopX}
                                    y1={ry - 7}
                                    x2={ghostStopX}
                                    y2={ry + 7}
                                    className={styles.refLine}
                                  />
                                  <circle cx={eeX} cy={ry} r={5.5} className={puckClassName(pname)} />
                                </>
                              );
                            })()}
                          </>
                        )}
                      </g>
                    );
                  })}

                  {/* Opaque pills on 1D track */}
                  {p1TrackPills.map(p => (
                    <g key={p.id}>
                      <rect
                        x={p.x - p.w * 0.5}
                        y={p.y - p.h * 0.5}
                        width={p.w}
                        height={p.h}
                        rx={4}
                        className={p.bgCls}
                      />
                      <text x={p.x} y={p.y + 3} textAnchor="middle" className={p.textCls}>
                        {p.label}
                      </text>
                    </g>
                  ))}
                </svg>

                {/* Regular-flow footer below Panel 1 SVG */}
                <div className={styles.canvasFooter}>
                  <div className={styles.legendRow}>
                    {snap.isMovingMode ? (
                      <>
                        <span>
                          <i className={`${styles.swatch} ${styles.swatchWait}`} />
                          {t.phaseNames.agent_wait_idle}
                        </span>
                        <span>
                          <i className={`${styles.swatch} ${styles.swatchSyncExec}`} />
                          {t.phaseNames.sync_exec}
                        </span>
                        <span>
                          <i className={`${styles.swatch} ${styles.swatchDispatch}`} />
                          {t.phaseNames.primitive_dispatch}
                        </span>
                        <span>
                          <i className={`${styles.swatch} ${styles.swatchAsyncMicro}`} />
                          {t.phaseNames.async_micro_action}
                        </span>
                      </>
                    ) : (
                      <>
                        <span>
                          <i className={`${styles.swatch} ${styles.swatchCruise}`} />
                          {t.phaseNames.cruise}
                        </span>
                        <span>
                          <i className={`${styles.swatch} ${styles.swatchCoast}`} />
                          {t.phaseNames.reaction_coast}
                        </span>
                        <span>
                          <i className={`${styles.swatch} ${styles.swatchBrake}`} />
                          {t.phaseNames.braking}
                        </span>
                        <span>
                          <i className={`${styles.swatch} ${styles.swatchWall}`} />
                          {t.panel2LegendWall}
                        </span>
                      </>
                    )}
                  </div>
                  <p className={styles.inspectMeta} aria-live="polite">
                    {inspectedNode
                      ? fillTpl(t.panel1InspectFmt, {
                          arch: t.archNames[inspectedNode.profile],
                          kind: t.panel1NodeKinds[inspectedNode.kind],
                          t: fmtNum(inspectedNode.tS, 2),
                          phase: t.phaseNames[inspectedNode.phase],
                          x: fmtNum(inspectedNode.xEeM, 3),
                          v: fmtNum(inspectedNode.vEeMps, 2),
                          reason: inspectedNode.gateReason,
                          verdict: inspectedNode.verdict,
                        })
                      : `${fillTpl(t.panel1CursorSummaryFmt, {
                          t: fmtNum(safeCursorS, 2),
                          xa: fmtNum(instantSamples.serial_blocking.x_ee_m, 3),
                          pa: t.phaseNames[instantSamples.serial_blocking.phase],
                          xb: fmtNum(instantSamples.offloaded_serial.x_ee_m, 3),
                          pb: t.phaseNames[instantSamples.offloaded_serial.phase],
                          xc: fmtNum(instantSamples.flash_async_decoupled.x_ee_m, 3),
                          pc: t.phaseNames[instantSamples.flash_async_decoupled.phase],
                        })} · ${t.panel1InspectHint}`}
                  </p>
                </div>
              </div>
            </div>

            {/* PANEL 2: Braking Envelope & Overshoot OR 4-tier gamma Idle Drift */}
            <div className={styles.chartBlock}>
              <div className={styles.chartHeader}>
                <h4 className={styles.panelTitle}>
                  <BarChart3 size={15} aria-hidden="true" />
                  {snap.isMovingMode ? t.panel2HeadingMoving : t.panel2HeadingHazard}
                </h4>
                <span className={styles.tagPill}>
                  {snap.isMovingMode ? t.panel2BadgeMoving : t.panel2BadgeHazard}
                </span>
              </div>

              <div className={styles.svgFrame}>
                {!snap.isMovingMode ? (
                  <svg
                    className={styles.sceneSvg}
                    viewBox={`0 0 ${P2_W} ${P2_H_HAZARD}`}
                    role="group"
                    aria-label={t.panel2AriaHazard}>
                    <defs>
                      <pattern
                        id={`${baseId}-p2-hatch`}
                        width="7"
                        height="7"
                        patternTransform="rotate(45 0 0)"
                        patternUnits="userSpaceOnUse">
                        <line x1="0" y1="0" x2="0" y2="7" className={styles.hatchLineDanger} />
                      </pattern>
                    </defs>

                    {/* Hatched violation zone x > 0.36 m */}
                    {(() => {
                      const wallX = sxHazBar(snap.cfg.hazard_x_m);
                      const zW = Math.max(0, P2_W - P2_PAD_R - wallX);
                      return (
                        <g>
                          <rect x={wallX} y={32} width={zW} height={178} className={styles.hazardZoneRect} />
                          <rect x={wallX} y={32} width={zW} height={178} fill={`url(#${baseId}-p2-hatch)`} />
                        </g>
                      );
                    })()}

                    {/* X grid */}
                    {[0, 0.25, 0.5, 0.75, 1].map((f, idx) => {
                      const xm = round6(f * hazardScaleMaxM);
                      const gx = sxHazBar(xm);
                      return (
                        <g key={`p2-hx-${idx}`}>
                          <line x1={gx} y1={32} x2={gx} y2={210} className={styles.gridLine} />
                          <text x={gx} y={226} textAnchor="middle" className={styles.axisLabel}>
                            {fmtNum(xm, 2)}m
                          </text>
                        </g>
                      );
                    })}

                    {/* Reference lines: x_at_hazard = 0.20 m & x_hazard = 0.36 m */}
                    <line
                      x1={sxHazBar(snap.cfg.v_cruise_mps * snap.cfg.hazard_trigger_s)}
                      y1={32}
                      x2={sxHazBar(snap.cfg.v_cruise_mps * snap.cfg.hazard_trigger_s)}
                      y2={210}
                      className={styles.refLine}
                    />
                    <line
                      x1={sxHazBar(snap.cfg.hazard_x_m)}
                      y1={32}
                      x2={sxHazBar(snap.cfg.hazard_x_m)}
                      y2={210}
                      className={styles.hazardLine}
                    />

                    {/* Stacked bars per architecture */}
                    {PROFILE_ORDER.map((pname, idx) => {
                      const h = snap.hazardByProfile[pname].summary;
                      const rowY = 56 + idx * 54;
                      const x0 = sxHazBar(0);
                      const xHaz = sxHazBar(h.x_at_hazard_m);
                      const xBrakeStart = sxHazBar(h.x_at_hazard_m + h.reaction_distance_m);
                      const xStop = sxHazBar(h.x_stop_m);
                      const ariaLbl = fillTpl(t.panel2FooterHazardFmt, {
                        arch: t.archNames[pname],
                        react: fmtNum(h.reaction_latency_s, 3),
                        dr: fmtNum(h.reaction_distance_m, 3),
                        db: fmtNum(h.braking_distance_m, 3),
                        ds: fmtNum(h.stopping_distance_m, 3),
                        xs: fmtNum(h.x_stop_m, 3),
                        ov: fmtNum(h.overshoot_m, 3),
                      });
                      return (
                        <g key={`p2-row-${pname}`}>
                          <text x={P2_PAD_L - 10} y={rowY + 10} textAnchor="end" className={styles.svgArchPrimary}>
                            {t.archLine1[pname]}
                          </text>
                          <text x={P2_PAD_L - 10} y={rowY + 22} textAnchor="end" className={styles.svgArchSub}>
                            {t.archLine2[pname]}
                          </text>
                          <rect x={x0} y={rowY} width={P2_PLOT_W} height={24} rx={5} className={styles.laneBg} />
                          <rect
                            x={x0}
                            y={rowY + 2}
                            width={Math.max(0, xHaz - x0)}
                            height={20}
                            rx={3}
                            className={styles.barPreHazard}
                          />
                          <rect
                            x={xHaz}
                            y={rowY + 2}
                            width={Math.max(0, xBrakeStart - xHaz)}
                            height={20}
                            className={styles.phaseCoast}
                          />
                          <rect
                            x={xBrakeStart}
                            y={rowY + 2}
                            width={Math.max(2, xStop - xBrakeStart)}
                            height={20}
                            rx={2}
                            className={styles.phaseBrake}
                          />
                          <g
                            role="button"
                            tabIndex={0}
                            aria-label={ariaLbl}
                            className={styles.markerHit}
                            onClick={() => setInspectedBarProfile(pname)}
                            onFocus={() => setInspectedBarProfile(pname)}
                            onKeyDown={e => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setInspectedBarProfile(pname);
                              }
                            }}>
                            <circle cx={xStop} cy={rowY + 12} r={10} fill="transparent" />
                            <circle cx={xStop} cy={rowY + 12} r={8} className={styles.markerFocus} />
                            <circle
                              cx={xStop}
                              cy={rowY + 12}
                              r={4.8}
                              className={h.hazard_violated ? styles.markerDanger : styles.markerSuccess}
                            />
                          </g>
                        </g>
                      );
                    })}

                    {/* Opaque non-overlapping pills */}
                    {p2HazardPills.map(p => (
                      <g key={p.id}>
                        <rect
                          x={p.x - p.w * 0.5}
                          y={p.y - p.h * 0.5}
                          width={p.w}
                          height={p.h}
                          rx={4}
                          className={p.bgCls}
                        />
                        <text x={p.x} y={p.y + 3} textAnchor="middle" className={p.textCls}>
                          {p.label}
                        </text>
                      </g>
                    ))}
                  </svg>
                ) : (
                  <svg
                    className={styles.sceneSvg}
                    viewBox={`0 0 ${P2_W} ${P2_H_MOVING}`}
                    role="group"
                    aria-label={t.panel2AriaMoving}>
                    {/* Drift X grid */}
                    {[0, 0.25, 0.5, 0.75, 1].map((f, idx) => {
                      const dS = round6(f * driftScaleMaxS);
                      const gx = sxDrift(dS);
                      return (
                        <g key={`p2-mx-${idx}`}>
                          <line x1={gx} y1={18} x2={gx} y2={248} className={styles.gridLine} />
                          <text x={gx} y={263} textAnchor="middle" className={styles.axisLabel}>
                            {fmtNum(dS, 1)}s
                          </text>
                        </g>
                      );
                    })}

                    {/* 4 gamma tiers */}
                    {snap.gammaSweep.map((row, idx) => {
                      const baseY = 24 + idx * 58;
                      const isActive = Math.abs(params.gamma - row.gamma) < 1e-9;
                      const sb = row.runs.serial_blocking;
                      const off = row.runs.offloaded_serial;
                      const fl = row.runs.flash_async_decoupled;
                      return (
                        <g
                          key={row.mode}
                          role="button"
                          tabIndex={0}
                          aria-label={`${t.timingModes[row.mode]}: A=${fmtNum(sb.idle_sim_drift_s, 2)}s, B=${fmtNum(off.idle_sim_drift_s, 2)}s, C=${fmtNum(fl.idle_sim_drift_s, 2)}s`}
                          className={styles.markerHit}
                          onClick={() => updateParam('gamma', row.gamma)}
                          onKeyDown={e => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              updateParam('gamma', row.gamma);
                            }
                          }}>
                          <rect
                            x={P2_PAD_L}
                            y={baseY}
                            width={P2_PLOT_W}
                            height={48}
                            rx={6}
                            className={isActive ? styles.laneBgActive : styles.laneBg}
                          />
                          <text x={P2_PAD_L - 10} y={baseY + 21} textAnchor="end" className={styles.svgArchPrimary}>
                            {row.mode}
                          </text>
                          <text x={P2_PAD_L - 10} y={baseY + 35} textAnchor="end" className={styles.svgArchSub}>
                            γ = {row.gamma}
                          </text>

                          {/* A / B / C horizontal bars */}
                          <rect
                            x={P2_PAD_L + 2}
                            y={baseY + 6}
                            width={Math.max(2, sxDrift(sb.idle_sim_drift_s) - P2_PAD_L)}
                            height={10}
                            rx={2}
                            className={styles.barSerial}
                          />
                          <rect
                            x={P2_PAD_L + 2}
                            y={baseY + 19}
                            width={Math.max(2, sxDrift(off.idle_sim_drift_s) - P2_PAD_L)}
                            height={10}
                            rx={2}
                            className={styles.barOffload}
                          />
                          <rect
                            x={P2_PAD_L + 2}
                            y={baseY + 32}
                            width={Math.max(2, sxDrift(fl.idle_sim_drift_s) - P2_PAD_L)}
                            height={10}
                            rx={2}
                            className={styles.barAsync}
                          />
                        </g>
                      );
                    })}

                    {/* Opaque non-overlapping pills */}
                    {p2MovingPills.map(p => (
                      <g key={p.id}>
                        <rect
                          x={p.x - p.w * 0.5}
                          y={p.y - p.h * 0.5}
                          width={p.w}
                          height={p.h}
                          rx={4}
                          className={p.bgCls}
                        />
                        <text x={p.x} y={p.y + 3} textAnchor="middle" className={p.textCls}>
                          {p.label}
                        </text>
                      </g>
                    ))}
                  </svg>
                )}

                {/* Regular-flow footer below Panel 2 SVG */}
                <div className={styles.canvasFooter}>
                  <div className={styles.legendRow}>
                    {!snap.isMovingMode ? (
                      <>
                        <span>
                          <i className={`${styles.swatch} ${styles.swatchPreHazard}`} />
                          {t.panel2LegendPreHazard}
                        </span>
                        <span>
                          <i className={`${styles.swatch} ${styles.swatchCoast}`} />
                          {t.panel2LegendReact}
                        </span>
                        <span>
                          <i className={`${styles.swatch} ${styles.swatchBrake}`} />
                          {t.panel2LegendBrake}
                        </span>
                        <span>
                          <i className={`${styles.swatch} ${styles.swatchWall}`} />
                          {t.panel2LegendWall}
                        </span>
                      </>
                    ) : (
                      <>
                        <span>
                          <i className={`${styles.swatch} ${styles.swatchCoast}`} />
                          {t.archNames.serial_blocking}
                        </span>
                        <span>
                          <i className={`${styles.swatch} ${styles.swatchSyncExec}`} />
                          {t.archNames.offloaded_serial}
                        </span>
                        <span>
                          <i className={`${styles.swatch} ${styles.swatchAsyncMicro}`} />
                          {t.archNames.flash_async_decoupled}
                        </span>
                      </>
                    )}
                  </div>
                  <p className={styles.inspectMeta} aria-live="polite">
                    {!snap.isMovingMode
                      ? inspectedBarProfile
                        ? fillTpl(t.panel2FooterHazardFmt, {
                            arch: t.archNames[inspectedBarProfile],
                            react: fmtNum(
                              snap.hazardByProfile[inspectedBarProfile].summary.reaction_latency_s,
                              3,
                            ),
                            dr: fmtNum(
                              snap.hazardByProfile[inspectedBarProfile].summary.reaction_distance_m,
                              3,
                            ),
                            db: fmtNum(
                              snap.hazardByProfile[inspectedBarProfile].summary.braking_distance_m,
                              3,
                            ),
                            ds: fmtNum(
                              snap.hazardByProfile[inspectedBarProfile].summary.stopping_distance_m,
                              3,
                            ),
                            xs: fmtNum(
                              snap.hazardByProfile[inspectedBarProfile].summary.x_stop_m,
                              3,
                            ),
                            ov: fmtNum(
                              snap.hazardByProfile[inspectedBarProfile].summary.overshoot_m,
                              3,
                            ),
                          })
                        : t.panel2FooterHazardDefault
                      : t.panel2FooterMovingDefault}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Three-Architecture Honest Verdict Cards */}
        <section className={styles.cardsSection} aria-label={t.cardsHeading}>
          <h4 className={styles.panelTitle}>
            <ShieldCheck size={15} aria-hidden="true" />
            {t.cardsHeading}
          </h4>
          <div className={styles.archCardsGrid}>
            {PROFILE_ORDER.map(pname => {
              const prof = snap.profiles[pname];
              const haz = snap.hazardByProfile[pname].summary;
              const mc = snap.hazardByProfile[pname].marginCheck;
              const mov = snap.movingByProfile[pname].summary;
              const cardStatusCls =
                !haz.hazard_violated && mc.all_ok
                  ? styles.archCardSafe
                  : haz.hazard_violated
                    ? styles.archCardDanger
                    : '';
              return (
                <article key={pname} className={`${styles.archCard} ${cardStatusCls}`}>
                  <div className={styles.archCardHead}>
                    <div className={styles.archCardTitleRow}>
                      <h5 className={styles.archCardTitle}>{t.archNames[pname]}</h5>
                    </div>
                    <span className={styles.archTopologyTag}>
                      {prof.async_preempt ? t.archTopologyAsync : t.archTopologySync}
                    </span>
                  </div>

                  <dl className={styles.metricList}>
                    <div className={styles.metricItem}>
                      <dt>{t.cardReactLabel}</dt>
                      <dd>{fillTpl(t.secondsFmt, {val: fmtNum(haz.reaction_latency_s, 3)})}</dd>
                    </div>
                    <div className={styles.metricItem}>
                      <dt>{t.cardDstopLabel}</dt>
                      <dd>{fillTpl(t.metersFmt, {val: fmtNum(haz.stopping_distance_m, 4)})}</dd>
                    </div>
                    <div className={styles.metricItem}>
                      <dt>{t.cardOvershootLabel}</dt>
                      <dd className={haz.hazard_violated ? styles.valDanger : styles.valSafe}>
                        {fillTpl(t.metersFmt, {val: fmtNum(haz.overshoot_m, 4)})}
                      </dd>
                    </div>
                    <div className={styles.metricItem}>
                      <dt>{t.cardGateReasonLabel}</dt>
                      <dd>{haz.gate_reason}</dd>
                    </div>
                    <div className={styles.metricItem}>
                      <dt>{t.cardVerdictLabel}</dt>
                      <dd>
                        <span className={`${styles.miniPill} ${verdictBadgeClass(haz.verdict)}`}>
                          {haz.verdict}
                        </span>
                      </dd>
                    </div>
                    {snap.isMovingMode && (
                      <>
                        <div className={styles.metricItem}>
                          <dt>{t.cardMovingResultLabel}</dt>
                          <dd className={mov.intercepted ? styles.valSafe : styles.valDanger}>
                            {mov.intercepted ? t.cardIntercepted : t.cardEscaped} (
                            {fillTpl(t.secondsFmt, {val: fmtNum(mov.sim_time_s, 2)})})
                          </dd>
                        </div>
                        <div className={styles.metricItem}>
                          <dt>{t.cardIdleDriftLabel}</dt>
                          <dd>{fillTpl(t.secondsFmt, {val: fmtNum(mov.idle_sim_drift_s, 4)})}</dd>
                        </div>
                      </>
                    )}
                  </dl>

                  {/* Honest preempt_margin_all_ok block with time/space budget breakdown */}
                  <div className={styles.marginBox}>
                    <div className={styles.marginBoxHead}>
                      <span>{t.cardMarginHeading}</span>
                      <span
                        className={`${styles.miniPill} ${
                          mc.all_ok ? styles.badgeSuccess : styles.badgeDanger
                        }`}>
                        {mc.all_ok ? t.cardPass : t.cardFail}
                      </span>
                    </div>
                    <div className={styles.marginSubList}>
                      <div className={styles.marginSubRow}>
                        <span>{fillTpl(t.cardTimeBudgetFmt, {val: fmtNum(mc.total_delay_s, 3)})}</span>
                        <span
                          className={`${styles.miniPill} ${
                            mc.time_budget_ok ? styles.badgeSuccess : styles.badgeDanger
                          }`}>
                          {mc.time_budget_ok ? t.cardPass : t.cardFail}
                        </span>
                      </div>
                      <div className={styles.marginSubRow}>
                        <span>
                          {fillTpl(t.cardSpaceBudgetFmt, {val: fmtNum(mc.stopping_distance_m, 3)})}
                        </span>
                        <span
                          className={`${styles.miniPill} ${
                            mc.space_budget_ok ? styles.badgeSuccess : styles.badgeDanger
                          }`}>
                          {mc.space_budget_ok ? t.cardPass : t.cardFail}
                        </span>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Bottom Section: 4+1 Fault Matrix + SafetyInterlock Reset Micro-Drill */}
        <div className={styles.bottomGrid}>
          {/* 4+1 Sensing Fault Matrix */}
          <section className={styles.sectionCard} aria-label={t.faultMatrixHeading}>
            <h4 className={styles.panelTitle}>
              <ShieldAlert size={15} aria-hidden="true" />
              {t.faultMatrixHeading}
            </h4>
            <div className={styles.tableScroll}>
              <table className={styles.diagTable}>
                <thead>
                  <tr>
                    <th>{t.faultColCase}</th>
                    <th>{t.faultColInput}</th>
                    <th>{t.faultColAction}</th>
                    <th>{t.faultColReason}</th>
                    <th>{t.faultColVerdict}</th>
                    <th>{t.faultColIsolation}</th>
                  </tr>
                </thead>
                <tbody>
                  {snap.staleSuite.cases.map(item => (
                    <tr key={item.case}>
                      <td>{item.case}</td>
                      <td>{faultInputLabel(item.case)}</td>
                      <td>
                        <span
                          className={`${styles.miniPill} ${
                            item.gate_ok ? styles.badgeSuccess : styles.badgeDanger
                          }`}>
                          {item.gate_action}
                        </span>
                      </td>
                      <td>{item.gate_reason}</td>
                      <td>
                        <span className={`${styles.miniPill} ${verdictBadgeClass(item.verdict)}`}>
                          {item.verdict}
                        </span>
                      </td>
                      <td>
                        {item.write_blocked_after_fault
                          ? t.faultWriteBlocked
                          : t.faultWriteAllowed}
                      </td>
                    </tr>
                  ))}
                  {/* +1 Live closed-loop stale row */}
                  <tr>
                    <td>{t.faultClosedLoopName}</td>
                    <td>
                      {fillTpl(t.faultClosedLoopInputFmt, {
                        age: fmtNum(params.injectedFrameAgeS, 2),
                        max: fmtNum(params.maxFrameAgeS, 2),
                      })}
                    </td>
                    <td>
                      <span
                        className={`${styles.miniPill} ${
                          snap.staleSuite.closed_loop_stale.stale_stop_events > 0
                            ? styles.badgeDanger
                            : styles.badgeSuccess
                        }`}>
                        {snap.staleSuite.closed_loop_stale.stale_stop_events > 0
                          ? 'SAFE_STOP'
                          : 'CONTINUE'}
                      </span>
                    </td>
                    <td>{snap.staleSuite.closed_loop_stale.gate_reason}</td>
                    <td>
                      <span
                        className={`${styles.miniPill} ${verdictBadgeClass(
                          snap.staleSuite.closed_loop_stale.verdict,
                        )}`}>
                        {snap.staleSuite.closed_loop_stale.verdict}
                      </span>
                    </td>
                    <td>
                      react={fillTpl(t.secondsFmt, {
                        val: fmtNum(snap.staleSuite.closed_loop_stale.reaction_latency_s, 3),
                      })}{' '}
                      · d_stop={fillTpl(t.metersFmt, {
                        val: fmtNum(snap.staleSuite.closed_loop_stale.stopping_distance_m, 4),
                      })}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* SafetyInterlock Micro-Drill */}
          <section className={styles.sectionCard} aria-label={t.drillHeading}>
            <h4 className={styles.panelTitle}>
              <Lock size={15} aria-hidden="true" />
              {t.drillHeading}
            </h4>

            <div className={styles.drillStatusStrip}>
              <span>
                {t.drillVerdictLabel}:{' '}
                <span className={`${styles.miniPill} ${verdictBadgeClass(drillState.verdict)}`}>
                  {drillState.verdict}
                </span>
              </span>
              <span
                className={`${styles.permChip} ${
                  drillState.allowRead ? styles.badgeSuccess : styles.badgeDanger
                }`}>
                {t.drillPermRead}: {drillState.allowRead ? t.drillAllow : t.drillBlock}
              </span>
              <span
                className={`${styles.permChip} ${
                  drillState.allowReversible ? styles.badgeSuccess : styles.badgeDanger
                }`}>
                {t.drillPermRev}: {drillState.allowReversible ? t.drillAllow : t.drillBlock}
              </span>
              <span
                className={`${styles.permChip} ${
                  drillState.allowIrreversible ? styles.badgeSuccess : styles.badgeDanger
                }`}>
                {t.drillPermIrrev}: {drillState.allowIrreversible ? t.drillAllow : t.drillBlock}
              </span>
            </div>

            <div className={styles.drillBtnRow}>
              <button
                type="button"
                className={`${styles.actionBtn} ${styles.actionWarn}`}
                onClick={handleDrillContactStop}>
                {t.drillBtnContactStop}
              </button>
              <button
                type="button"
                className={`${styles.actionBtn} ${styles.actionDanger}`}
                onClick={handleDrillLatchEstop}>
                {t.drillBtnLatchEstop}
              </button>
              <button
                type="button"
                className={styles.actionBtn}
                onClick={() => handleDrillResolve(true, 'true')}>
                {t.drillBtnResolveTrue}
              </button>
              <button
                type="button"
                className={styles.actionBtn}
                onClick={() => handleDrillResolve(1, '1')}>
                {t.drillBtnResolveBad}
              </button>
              <button type="button" className={styles.actionBtn} onClick={handleDrillRestart}>
                <RotateCcw size={14} aria-hidden="true" />
                {t.drillBtnRestart}
              </button>
            </div>

            <div className={styles.drillKeyRow}>
              <label htmlFor={`${baseId}-rkey`} className={styles.miniLabel}>
                {t.drillKeyLabel}
              </label>
              <input
                id={`${baseId}-rkey`}
                type="text"
                className={styles.keyInput}
                value={resetKeyInput}
                onChange={e => setResetKeyInput(e.target.value)}
              />
              <button
                type="button"
                className={`${styles.actionBtn} ${styles.actionPrimary}`}
                onClick={() => handleDrillResetWithAck(true, 'true')}>
                {t.drillBtnResetTrue}
              </button>
              <button
                type="button"
                className={styles.actionBtn}
                onClick={handleDrillReplayDemo}>
                {t.drillBtnReplayDemo}
              </button>
            </div>

            <div className={styles.ackRow}>
              <span className={styles.miniLabel}>{t.drillInvalidLabel}</span>
              {INVALID_ACK_SAMPLES.map(sample => (
                <button
                  key={sample.id}
                  type="button"
                  className={styles.ackChip}
                  onClick={() =>
                    handleDrillResetWithAck(sample.value, sample.label, `bad-${sample.id}`)
                  }>
                  {sample.label}
                </button>
              ))}
            </div>

            <p className={styles.drillLedgerLine}>
              {fillTpl(t.drillLedgerFmt, {
                count: drillState.bypassCount,
                keys:
                  drillState.ledgerKeys.length > 0
                    ? drillState.ledgerKeys.join(', ')
                    : t.drillLedgerEmpty,
              })}
            </p>

            <ul className={styles.drillLog} aria-live="polite">
              {drillState.logs.map((entry, idx) => (
                <li key={idx}>{formatDrillLog(entry)}</li>
              ))}
            </ul>
          </section>
        </div>

        {/* Collapsible Python CLI Alignment Reference Table */}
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
                <ChevronUp size={16} aria-hidden="true" />
              ) : (
                <ChevronDown size={16} aria-hidden="true" />
              )}
            </span>
          </button>

          {diagOpen && (
            <div id={diagPanelId} className={styles.diagBody}>
              <h5 className={styles.diagSubhead}>{t.diagMovingHeading}</h5>
              <div className={styles.tableScroll}>
                <table className={styles.diagTable}>
                  <thead>
                    <tr>
                      <th>timing_mode</th>
                      <th>gamma</th>
                      <th>profile</th>
                      <th>intercepted</th>
                      <th>escaped</th>
                      <th>turns</th>
                      <th>sim_time_s</th>
                      <th>idle_sim_drift_s</th>
                      <th>err_m</th>
                    </tr>
                  </thead>
                  <tbody>
                    {defaultRef.experiments.serial_vs_async?.runs.map((r, idx) => (
                      <tr key={idx}>
                        <td>{r.timing_mode}</td>
                        <td>{r.gamma}</td>
                        <td>{r.profile}</td>
                        <td>{String(r.intercepted)}</td>
                        <td>{String(r.target_escaped)}</td>
                        <td>{r.turns}</td>
                        <td>{fmtNum(r.sim_time_s, 3)}</td>
                        <td>{fmtNum(r.idle_sim_drift_s, 4)}</td>
                        <td>{fmtNum(r.final_tracking_error_m, 4)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <h5 className={styles.diagSubhead}>{t.diagHazardHeading}</h5>
              <div className={styles.tableScroll}>
                <table className={styles.diagTable}>
                  <thead>
                    <tr>
                      <th>experiment</th>
                      <th>profile</th>
                      <th>react_s</th>
                      <th>d_react_m</th>
                      <th>d_brake_m</th>
                      <th>d_stop_m</th>
                      <th>x_stop_m</th>
                      <th>overshoot_m</th>
                      <th>margin_ok</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      ...(defaultRef.experiments.sudden_hazard_stop?.runs ?? []),
                      ...(defaultRef.experiments.jitter_spike?.runs ?? []),
                    ].map((r, idx) => (
                      <tr key={idx}>
                        <td>{r.experiment}</td>
                        <td>{r.profile}</td>
                        <td>{fmtNum(r.reaction_latency_s, 3)}</td>
                        <td>{fmtNum(r.reaction_distance_m, 4)}</td>
                        <td>{fmtNum(r.braking_distance_m, 4)}</td>
                        <td>{fmtNum(r.stopping_distance_m, 4)}</td>
                        <td>{fmtNum(r.x_stop_m, 4)}</td>
                        <td>{fmtNum(r.overshoot_m, 4)}</td>
                        <td>{String(r.preempt_margin_all_ok)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </figure>
  );
}
