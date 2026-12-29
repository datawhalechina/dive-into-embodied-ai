/**
 * Deterministic, pure TypeScript, zero-dependency, SSR-safe simulation kernel
 * for the Tri-Rate Asynchronous Inference Architecture (Agent 1 Hz / VLA 50 Hz /
 * PD 500 Hz) matching `docs/foundations/vla/13.edge-deployment-and-tri-rate-architecture.md`
 * (§5.2 timing equations and §6.3 `SafetyConfig` / `TriRateSafetyController`).
 *
 * Educational boundary: Runs strictly in the browser with a fixed-seed PRNG
 * and conceptual latency/budget parameters. It does NOT represent measured
 * Jetson Orin, x86 IPC, or AMD ROCm benchmarks, robot dynamics, or hardware
 * E-stop / STO behavior.
 */

export type SafetyState =
  | 'L0_NOMINAL'
  | 'L1_AGENT_STALE'
  | 'L2_VLA_UNDERRUN'
  | 'L3_SAFE_DAMP_ESTOP';

export type PresetId =
  | 'nominal'
  | 'rtc_low_margin'
  | 'agent_stale_l1'
  | 'vla_underrun_l2'
  | 'timeout_latch_l3'
  | 'nan_estop_reset';

export type ObsFaultMode = 'none' | 'stale' | 'future_skew';

export type VlaJobStatus = 'ok' | 'late' | 'stalled' | 'nan' | 'timeout';

export interface TriRateParams {
  /** Agent / VLM thinking latency baseline (ms). Conceptual default 220 ms. */
  readonly vlmLatencyMs: number;
  /** VLA inference baseline latency (ms). Default 97 ms (Ch.10 pi0.5 RTC scale). */
  readonly vlaLatencyMs: number;
  /** Action chunk prediction horizon H (steps at 50 Hz). */
  readonly chunkHorizonH: number;
  /** Inference / network tail jitter amplitude (ms). Default 20 ms (Ch.10 LAN scale). */
  readonly networkJitterMs: number;
  /** 500 Hz PD control scheduling jitter amplitude (ms). Conceptual only. */
  readonly pdJitterMs: number;
}

export interface FaultInjectionConfig {
  /** Drop Agent 1 Hz heartbeats from t = 0.0 s until t = 4.8 s. */
  readonly agentDisconnect: boolean;
  /** Temporary VLA worker stall (~0.30 s underrun, recovers before 0.40 s timeout). */
  readonly vlaStall: boolean;
  /** Extended VLA outage from t = 2.0 s onward (> max_underrun_s, latches L3). */
  readonly vlaLongOutage: boolean;
  /** One-shot observation timestamp fault during [2.20 s, 2.30 s). */
  readonly obsFault: ObsFaultMode;
  /** One-shot NaN action chunk injected at t = 2.20 s. */
  readonly nanChunk: boolean;
}

export interface BypassEvent {
  readonly id: number;
  readonly atS: number;
  readonly kind: 'safe_stop' | 'estop';
}

export interface ResetAttempt {
  readonly id: number;
  readonly atS: number;
  readonly idempotencyKey: string;
  readonly operatorAck: unknown;
  readonly allFaultsCleared: unknown;
}

export interface TriRateSimConfig {
  readonly preset: PresetId;
  readonly params: TriRateParams;
  readonly faults: FaultInjectionConfig;
  readonly bypassEvents: readonly BypassEvent[];
  readonly resetAttempts: readonly ResetAttempt[];
  readonly seed?: number;
}

export interface AgentEvent {
  readonly id: number;
  readonly tTriggerS: number;
  readonly tDoneS: number;
  readonly latencyMs: number;
  readonly kind: 'heartbeat' | 'dropped' | 'slow_plan';
  readonly completed: boolean;
}

export interface VlaJob {
  readonly id: number;
  readonly tTriggerS: number;
  readonly tObsS: number;
  readonly tPublishS: number;
  readonly durationMs: number;
  readonly delayStepsD: number;
  readonly sTrigger: number;
  readonly horizonH: number;
  readonly slotIdx: 0 | 1 | 2;
  readonly status: VlaJobStatus;
  readonly spscSwap: boolean;
}

export interface PdBand {
  readonly startS: number;
  readonly endS: number;
  readonly state: SafetyState;
  readonly reason: string;
}

export interface PdSample {
  readonly tick: number;
  readonly tS: number;
  readonly state: SafetyState;
  readonly qRef: number;
  readonly qCmd: number;
  readonly dqCmd: number;
  readonly kpScale: number;
  readonly kdScale: number;
  readonly remainingSteps: number;
  readonly obsAgeMs: number | null;
  readonly chunkObsAgeMs: number | null;
  readonly agentAgeS: number | null;
  readonly readSlot: 0 | 1 | 2;
  readonly writeSlot: 0 | 1 | 2;
  readonly readySlot: 0 | 1 | 2;
  readonly newFlag: boolean;
  readonly tCtrlMs: number;
}

export interface StateTransition {
  readonly index: number;
  readonly timeS: number;
  readonly fromState: SafetyState;
  readonly toState: SafetyState;
  readonly reason: string;
  readonly bypassThrottle: boolean;
  readonly kpScale: number;
  readonly kdScale: number;
  readonly obsAgeMs: number | null;
  readonly chunkObsAgeMs: number | null;
  readonly remainingSteps: number;
}

export interface ResetReceipt {
  readonly index: number;
  readonly atS: number;
  readonly idempotencyKey: string;
  readonly operatorAckStrictTrue: boolean;
  readonly allFaultsClearedStrictTrue: boolean;
  readonly accepted: boolean;
  readonly replayed: boolean;
  readonly cachedStateAfter: SafetyState;
  readonly liveStateAfter: SafetyState;
  readonly reason: string;
}

export interface LatencySummary {
  readonly count: number;
  readonly p50Ms: number;
  readonly p95Ms: number;
  readonly p99Ms: number;
  readonly maxMs: number;
  readonly jitterRatioP99P50: number;
}

export interface PdBudgetSummary {
  readonly p50Ms: number;
  readonly p99Ms: number;
  readonly maxMs: number;
  readonly minMs: number;
  readonly wcMs: number;
  readonly jitterMs: number;
  readonly budgetLimitMs: number;
  readonly jMaxMs: number;
  readonly budgetOk: boolean;
  readonly jitterOk: boolean;
}

export interface TriRateSimResult {
  readonly durationS: number;
  readonly totalTicks: number;
  readonly sTrigger: number;
  readonly agentEvents: readonly AgentEvent[];
  readonly vlaJobs: readonly VlaJob[];
  readonly pdBands: readonly PdBand[];
  readonly pdSamples: readonly PdSample[];
  readonly fullTickSnapshots: readonly PdSample[];
  readonly transitions: readonly StateTransition[];
  readonly resetReceipts: readonly ResetReceipt[];
  readonly stateRatios: Readonly<Record<SafetyState, number>>;
  readonly vlaLatency: LatencySummary;
  readonly pdBudget: PdBudgetSummary;
  readonly avgDelayStepsD: number;
  readonly maxDelayStepsD: number;
  readonly minRemainingSteps: number;
  readonly maxChunkObsAgeMs: number;
  readonly spscSwapCount: number;
  readonly underrunEntryCount: number;
  readonly bypassEventCount: number;
  readonly estopLatchedAtEnd: boolean;
}

// ---------------------------------------------------------------------------
// Exact SafetyConfig defaults aligned with Ch.13 §6.3 & §5.2 equations
// ---------------------------------------------------------------------------

export const SAFETY_CONFIG = {
  nJoints: 1,
  dtPdS: 0.002, // 500 Hz control period
  dtVlaS: 0.02, // 50 Hz VLA action step period
  upsampleRatioK: 10, // K = dt_vla / dt_pd = 10
  agentPeriodS: 1.0, // 1 Hz Agent cycle
  maxObsAgeS: 0.25, // max_obs_age_s = 0.25
  maxChunkObsAgeS: 0.35, // max_chunk_obs_age_s = 0.35
  maxAgentAgeS: 2.5, // max_agent_age_s = 2.5
  maxUnderrunS: 0.4, // max_underrun_s = 0.40
  maxFutureSkewS: 0.005, // max_future_skew_s = 0.005
  maxJointVelRps: 2.0, // max_joint_vel_rps = 2.0 rad/s
  agentStaleVelScale: 0.5, // agent_stale_vel_scale = 0.5
  underrunVelDecay: 0.85, // underrun_vel_decay = 0.85
  underrunKdScale: 1.5, // underrun_kd_scale = 1.5
  dSafeKdScale: 1.0, // d_safe_kd_scale = 1.0
} as const;

/**
 * Conceptual 500 Hz execution-path budget constants for Eq. (tri-rate-jitter-budget).
 * Illustrative only — NOT measured platform benchmarks.
 */
export const PD_BUDGET_MODEL = {
  baseSchedMs: 0.08,
  ipcMs: 0.05,
  filterMs: 0.12,
  busMs: 0.28,
  marginPdMs: 0.2,
  jMaxMs: 0.5,
} as const;

export const SIM_DURATION_S = 6.0;
export const TOTAL_TICKS = Math.round(SIM_DURATION_S / SAFETY_CONFIG.dtPdS); // 3000
export const DEFAULT_SEED = 0x51a7e202;
export const SENSOR_CAPTURE_LAG_S = 0.015;
export const REF_AMP_RAD = 0.55;
export const REF_FREQ_HZ = 0.52; // Peak velocity ~1.80 rad/s (< 2.0 L0, > 1.0 L1)

const SAMPLE_STRIDE = 5; // Every 10 ms (100 Hz) for smooth, lightweight SVG plots
const NAN_INJECT_S = 2.2;
const OBS_FAULT_START_S = 2.2;
const OBS_FAULT_END_S = 2.3;
const AGENT_DISCONNECT_END_S = 4.8;
const VLA_STALL_TRIGGER_S = 1.95;
const VLA_OUTAGE_START_S = 2.0;

export const SAFETY_STATE_ORDER: readonly SafetyState[] = [
  'L0_NOMINAL',
  'L1_AGENT_STALE',
  'L2_VLA_UNDERRUN',
  'L3_SAFE_DAMP_ESTOP',
];

export const PRESET_ORDER: readonly PresetId[] = [
  'nominal',
  'rtc_low_margin',
  'agent_stale_l1',
  'vla_underrun_l2',
  'timeout_latch_l3',
  'nan_estop_reset',
];

export const DEFAULT_PARAMS: TriRateParams = {
  vlmLatencyMs: 220,
  vlaLatencyMs: 97, // Ch.10 pi0.5 RTC GPU paper background scale
  chunkHorizonH: 25,
  networkJitterMs: 20, // Ch.10 LAN paper background scale (10-20 ms)
  pdJitterMs: 0.15,
};

export const DEFAULT_FAULTS: FaultInjectionConfig = {
  agentDisconnect: false,
  vlaStall: false,
  vlaLongOutage: false,
  obsFault: 'none',
  nanChunk: false,
};

export function createPresetConfig(preset: PresetId): TriRateSimConfig {
  if (preset === 'rtc_low_margin') {
    return {
      preset,
      params: {
        vlmLatencyMs: 240,
        vlaLatencyMs: 140,
        chunkHorizonH: 14,
        networkJitterMs: 65,
        pdJitterMs: 0.35,
      },
      faults: {...DEFAULT_FAULTS},
      bypassEvents: [],
      resetAttempts: [],
    };
  }
  if (preset === 'agent_stale_l1') {
    return {
      preset,
      params: {...DEFAULT_PARAMS},
      faults: {...DEFAULT_FAULTS, agentDisconnect: true},
      bypassEvents: [],
      resetAttempts: [],
    };
  }
  if (preset === 'vla_underrun_l2') {
    return {
      preset,
      params: {...DEFAULT_PARAMS},
      faults: {...DEFAULT_FAULTS, vlaStall: true},
      bypassEvents: [],
      resetAttempts: [],
    };
  }
  if (preset === 'timeout_latch_l3') {
    return {
      preset,
      params: {...DEFAULT_PARAMS},
      faults: {...DEFAULT_FAULTS, vlaLongOutage: true},
      bypassEvents: [],
      resetAttempts: [],
    };
  }
  if (preset === 'nan_estop_reset') {
    return {
      preset,
      params: {...DEFAULT_PARAMS},
      faults: {...DEFAULT_FAULTS, nanChunk: true},
      bypassEvents: [],
      resetAttempts: [
        {
          id: 1,
          atS: 3.0,
          idempotencyKey: 'rst-0',
          operatorAck: false,
          allFaultsCleared: true,
        },
        {
          id: 2,
          atS: 3.6,
          idempotencyKey: 'rst-0',
          operatorAck: true,
          allFaultsCleared: true,
        },
        {
          id: 3,
          atS: 4.2,
          idempotencyKey: 'rst-1',
          operatorAck: true,
          allFaultsCleared: true,
        },
      ],
    };
  }
  return {
    preset: 'nominal',
    params: {...DEFAULT_PARAMS},
    faults: {...DEFAULT_FAULTS},
    bypassEvents: [],
    resetAttempts: [],
  };
}

// ---------------------------------------------------------------------------
// Deterministic PRNG & pure math helpers
// ---------------------------------------------------------------------------

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function isValidInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

export function roundNum(value: number, digits = 4): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function clamp(value: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, value));
}

/**
 * Computes monotonic frame age matching `_compute_age_s` in Ch.13 §6.3.
 * Missing, non-finite, or future timestamps beyond `maxFutureSkewS` return null (fail-closed).
 */
export function computeAgeS(
  nowS: number | null,
  stampS: number | null,
  maxFutureSkewS: number = SAFETY_CONFIG.maxFutureSkewS,
): number | null {
  if (!isFiniteNumber(nowS) || !isFiniteNumber(stampS)) {
    return null;
  }
  if (stampS > nowS + maxFutureSkewS) {
    return null;
  }
  return Math.max(0, nowS - stampS);
}

export function computeTriggerStep(horizonH: number): number {
  const h = Math.max(2, Math.round(horizonH));
  return Math.max(1, Math.min(h - 1, Math.floor(h * 0.5), 8));
}

function sampleTailMs(baseMs: number, jitterMs: number, rng: () => number): number {
  const u1 = rng();
  const u2 = rng();
  // Mostly mild fluctuation with ~10% positive heavy-tail spikes for realistic P99/P50.
  const offset = u2 > 0.9 ? 0.55 + 0.45 * u1 : -0.2 + 0.55 * u1;
  return Math.max(4, baseMs + offset * jitterMs);
}

function quantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(q * sorted.length) - 1),
  );
  return sorted[idx];
}

export function refJointPos(tS: number): number {
  return REF_AMP_RAD * Math.sin(2 * Math.PI * REF_FREQ_HZ * tS);
}

interface ChunkSlot {
  seq: number;
  valid: boolean;
  tTriggerS: number;
  tObsS: number;
  tPublishS: number;
  horizonH: number;
  isNan: boolean;
  actions: number[];
}

function makeEmptySlot(): ChunkSlot {
  return {
    seq: 0,
    valid: false,
    tTriggerS: 0,
    tObsS: 0,
    tPublishS: 0,
    horizonH: 1,
    isNan: false,
    actions: [],
  };
}

function buildChunkActions(tTriggerS: number, horizonH: number, isNan: boolean): number[] {
  const arr: number[] = new Array(horizonH);
  for (let i = 0; i < horizonH; i++) {
    arr[i] = refJointPos(tTriggerS + i * SAFETY_CONFIG.dtVlaS);
  }
  if (isNan && horizonH > 0) {
    arr[0] = Number.NaN;
  }
  return arr;
}

/**
 * Pure helper evaluating strict `reset_estop` semantics matching Ch.13 §6.3.
 * Never mutates the caller's receipt record, enforces `operatorAck === true`
 * and `allFaultsCleared === true`, and preserves replay immunity for cached keys.
 */
export function evaluateResetEstop(params: {
  readonly idempotencyKey: string;
  readonly operatorAck: unknown;
  readonly allFaultsCleared: unknown;
  readonly nowS: number | null;
  readonly currentState: SafetyState;
  readonly resetSeen: Readonly<Record<string, ResetReceipt>>;
  readonly nextIndex: number;
}): {
  readonly receipt: ResetReceipt;
  readonly shouldTransitionToL2: boolean;
  readonly storeKey: string | null;
} {
  const rawKey = params.idempotencyKey;
  const trimmedKey = typeof rawKey === 'string' ? rawKey.trim() : '';
  const ackStrict = params.operatorAck === true;
  const faultsStrict = params.allFaultsCleared === true;

  if (!trimmedKey) {
    return {
      receipt: {
        index: params.nextIndex,
        atS: isFiniteNumber(params.nowS) ? roundNum(params.nowS, 3) : 0,
        idempotencyKey: '',
        operatorAckStrictTrue: ackStrict,
        allFaultsClearedStrictTrue: faultsStrict,
        accepted: false,
        replayed: false,
        cachedStateAfter: params.currentState,
        liveStateAfter: params.currentState,
        reason: 'invalid_idempotency_key',
      },
      shouldTransitionToL2: false,
      storeKey: null,
    };
  }

  if (Object.prototype.hasOwnProperty.call(params.resetSeen, trimmedKey)) {
    const cached = params.resetSeen[trimmedKey];
    return {
      receipt: {
        index: params.nextIndex,
        atS: isFiniteNumber(params.nowS) ? roundNum(params.nowS, 3) : cached.atS,
        idempotencyKey: trimmedKey,
        operatorAckStrictTrue: ackStrict,
        allFaultsClearedStrictTrue: faultsStrict,
        accepted: cached.accepted,
        replayed: true,
        cachedStateAfter: cached.cachedStateAfter,
        // Live state is NOT overwritten when replaying a cached key.
        liveStateAfter: params.currentState,
        reason: `idempotent_replay:${cached.reason}`,
      },
      shouldTransitionToL2: false,
      storeKey: null,
    };
  }

  let accepted = false;
  let stateAfter: SafetyState = params.currentState;
  let reason: string;

  if (!ackStrict) {
    reason = 'missing_operator_ack';
  } else if (!isFiniteNumber(params.nowS)) {
    reason = 'invalid_clock';
  } else if (!faultsStrict) {
    reason = 'faults_not_cleared';
  } else {
    accepted = true;
    stateAfter = 'L2_VLA_UNDERRUN';
    reason = 'reset_accepted';
  }

  return {
    receipt: {
      index: params.nextIndex,
      atS: isFiniteNumber(params.nowS) ? roundNum(params.nowS, 3) : 0,
      idempotencyKey: trimmedKey,
      operatorAckStrictTrue: ackStrict,
      allFaultsClearedStrictTrue: faultsStrict,
      accepted,
      replayed: false,
      cachedStateAfter: stateAfter,
      liveStateAfter: stateAfter,
      reason,
    },
    shouldTransitionToL2: accepted,
    storeKey: trimmedKey,
  };
}

/**
 * Runs the full 6.0 s (3000-tick at 500 Hz) deterministic simulation.
 */
export function runTriRateSimulation(config: TriRateSimConfig): TriRateSimResult {
  const rng = createRng(config.seed ?? DEFAULT_SEED);
  const dtPd = SAFETY_CONFIG.dtPdS;
  const dtVla = SAFETY_CONFIG.dtVlaS;
  const K = SAFETY_CONFIG.upsampleRatioK;
  const H = Math.max(5, Math.min(50, Math.round(config.params.chunkHorizonH)));
  const sTrigger = computeTriggerStep(H);
  const vlmBaseMs = clamp(config.params.vlmLatencyMs, 50, 2800);
  const vlaBaseMs = clamp(config.params.vlaLatencyMs, 16, 350);
  const netJitterMs = clamp(config.params.networkJitterMs, 0, 240);
  const pdJitterMs = clamp(config.params.pdJitterMs, 0, 2.0);

  // Triple-Buffer SPSC state: {readIdx, writeIdx, readyIdx} is always a permutation of {0,1,2}.
  const slots: [ChunkSlot, ChunkSlot, ChunkSlot] = [
    {
      seq: 1,
      valid: true,
      tTriggerS: 0,
      tObsS: -SENSOR_CAPTURE_LAG_S,
      tPublishS: 0,
      horizonH: H,
      isNan: false,
      actions: buildChunkActions(0, H, false),
    },
    makeEmptySlot(),
    makeEmptySlot(),
  ];
  let readIdx: 0 | 1 | 2 = 0;
  let writeIdx: 0 | 1 | 2 = 1;
  let readyIdx: 0 | 1 | 2 = 2;
  let newFlag = false;
  let nextSeq = 2;
  let spscSwapCount = 0;

  // Agent 1 Hz state (warmed up at t = 0; single-flight non-preemptive polling)
  interface MutableAgentEvent {
    readonly id: number;
    readonly tTriggerS: number;
    readonly tDoneS: number;
    readonly latencyMs: number;
    readonly kind: 'heartbeat' | 'dropped' | 'slow_plan';
    completed: boolean;
  }
  const agentEvents: MutableAgentEvent[] = [];
  let agentStampS = 0;
  let agentInFlightDoneS: number | null = null;
  let agentInFlightEvent: MutableAgentEvent | null = null;
  let agentNextId = 1;
  let nextAgentTriggerTick = 0;

  // VLA producer state
  const vlaJobs: VlaJob[] = [];
  let nextJobId = 1;
  let inFlightJob: {
    id: number;
    tTriggerS: number;
    tObsS: number;
    tFinishS: number;
    durationMs: number;
    isNan: boolean;
    status: VlaJobStatus;
  } | null = null;
  let nanInjected = false;
  let stallWindowActive = false;
  let stallReleaseS = 0;
  let stallLogged = false;
  let outageLogged = false;
  let vlaHoldUntilReset = false;

  // Safety controller state (mirrors Ch.13 §6.3 TriRateSafetyController)
  let state: SafetyState = 'L0_NOMINAL';
  let estopLatched = false;
  let underrunStartS: number | null = null;
  let cmdQ = refJointPos(0);
  let cmdDq = 0;
  let lastReason = 'nominal';
  let kpScale = 1.0;
  let kdScale = 1.0;
  let underrunEntryCount = 0;
  let bypassEventCount = 0;

  // Index external bypass & reset events by tick for O(1) lookup
  const bypassByTick = new Map<number, BypassEvent[]>();
  for (const ev of config.bypassEvents) {
    const tk = clamp(Math.round(ev.atS / dtPd), 0, TOTAL_TICKS - 1);
    const list = bypassByTick.get(tk) ?? [];
    list.push(ev);
    bypassByTick.set(tk, list);
  }
  const resetsByTick = new Map<number, ResetAttempt[]>();
  for (const ev of config.resetAttempts) {
    const tk = clamp(Math.round(ev.atS / dtPd), 0, TOTAL_TICKS - 1);
    const list = resetsByTick.get(tk) ?? [];
    list.push(ev);
    resetsByTick.set(tk, list);
  }
  const resetSeen: Record<string, ResetReceipt> = {};
  const resetReceipts: ResetReceipt[] = [];

  // Output buffers
  const fullTickSnapshots: PdSample[] = new Array(TOTAL_TICKS);
  const pdSamples: PdSample[] = [];
  const transitions: StateTransition[] = [];
  const pdBands: PdBand[] = [];
  const stateTickCounts: Record<SafetyState, number> = {
    L0_NOMINAL: 0,
    L1_AGENT_STALE: 0,
    L2_VLA_UNDERRUN: 0,
    L3_SAFE_DAMP_ESTOP: 0,
  };
  const vlaLatenciesMs: number[] = [];
  const vlaDelaysD: number[] = [];
  const pdCtrlTimesMs: number[] = new Array(TOTAL_TICKS);
  let minRemainingSteps = H;
  let maxChunkObsAgeMs = 0;
  let lastBandStartS = 0;
  let lastBandState: SafetyState = state;
  let lastBandReason = lastReason;
  let transitionIdx = 1;

  const recordTransition = (
    timeS: number,
    prevState: SafetyState,
    nextState: SafetyState,
    reason: string,
    bypassThrottle: boolean,
    obsAgeMs: number | null,
    chunkObsAgeMs: number | null,
    remainingSteps: number,
  ) => {
    if (prevState === nextState && !bypassThrottle) return;
    if (nextState === 'L2_VLA_UNDERRUN' && prevState !== 'L2_VLA_UNDERRUN') {
      underrunEntryCount += 1;
    }
    if (bypassThrottle) {
      bypassEventCount += 1;
    }
    transitions.push({
      index: transitionIdx++,
      timeS: roundNum(timeS, 3),
      fromState: prevState,
      toState: nextState,
      reason,
      bypassThrottle,
      kpScale,
      kdScale,
      obsAgeMs: obsAgeMs === null ? null : roundNum(obsAgeMs, 1),
      chunkObsAgeMs: chunkObsAgeMs === null ? null : roundNum(chunkObsAgeMs, 1),
      remainingSteps,
    });
  };

  for (let tick = 0; tick < TOTAL_TICKS; tick++) {
    const nowS = roundNum(tick * dtPd, 6);
    const prevState = state;
    let tickBypass = false;

    // -----------------------------------------------------------------------
    // 1) Agent 1 Hz planning completion & single-flight trigger
    // -----------------------------------------------------------------------
    if (agentInFlightDoneS !== null && nowS >= agentInFlightDoneS) {
      agentStampS = nowS;
      agentInFlightDoneS = null;
      if (agentInFlightEvent !== null) {
        agentInFlightEvent.completed = true;
        agentInFlightEvent = null;
      }
    }
    if (tick === nextAgentTriggerTick) {
      nextAgentTriggerTick += Math.round(SAFETY_CONFIG.agentPeriodS / dtPd);
      const disconnected =
        config.faults.agentDisconnect &&
        nowS > 0.001 &&
        nowS < AGENT_DISCONNECT_END_S;
      if (disconnected) {
        agentEvents.push({
          id: agentNextId++,
          tTriggerS: nowS,
          tDoneS: roundNum(Math.min(SIM_DURATION_S, nowS + 0.25), 3),
          latencyMs: 0,
          kind: 'dropped',
          completed: false,
        });
      } else if (agentInFlightDoneS === null) {
        if (tick === 0) {
          agentStampS = 0;
        }
        if (tick === 0 && config.faults.agentDisconnect) {
          // Warm-start heartbeat pinned at t = 0; outage begins immediately after.
          agentEvents.push({
            id: agentNextId++,
            tTriggerS: 0,
            tDoneS: 0,
            latencyMs: 0,
            kind: 'heartbeat',
            completed: true,
          });
        } else {
          const durMs = roundNum(
            sampleTailMs(vlmBaseMs, Math.min(netJitterMs, 120), rng),
            1,
          );
          const doneS = roundNum(nowS + durMs / 1000, 3);
          const ev: MutableAgentEvent = {
            id: agentNextId++,
            tTriggerS: nowS,
            tDoneS: Math.min(SIM_DURATION_S, doneS),
            latencyMs: durMs,
            kind: durMs > 1000 ? 'slow_plan' : 'heartbeat',
            completed: false,
          };
          agentInFlightDoneS = doneS;
          agentInFlightEvent = ev;
          agentEvents.push(ev);
        }
      }
    }

    // -----------------------------------------------------------------------
    // 2) Manual bypass events (safe_stop / estop) — never throttled or deduped
    // -----------------------------------------------------------------------
    const bypassList = bypassByTick.get(tick);
    if (bypassList && bypassList.length > 0) {
      for (const ev of bypassList) {
        estopLatched = true;
        state = 'L3_SAFE_DAMP_ESTOP';
        cmdDq = 0;
        kpScale = 0;
        kdScale = SAFETY_CONFIG.dSafeKdScale;
        lastReason = `${ev.kind}:operator_bypass`;
        tickBypass = true;
        recordTransition(
          nowS,
          prevState,
          state,
          lastReason,
          true,
          null,
          null,
          0,
        );
      }
    }

    // -----------------------------------------------------------------------
    // 3) Reset attempts (strict boolean ack + idempotency key replay immunity)
    // -----------------------------------------------------------------------
    const resetList = resetsByTick.get(tick);
    if (resetList && resetList.length > 0) {
      for (const attempt of resetList) {
        const outcome = evaluateResetEstop({
          idempotencyKey: attempt.idempotencyKey,
          operatorAck: attempt.operatorAck,
          allFaultsCleared: attempt.allFaultsCleared,
          nowS,
          currentState: state,
          resetSeen,
          nextIndex: resetReceipts.length + 1,
        });
        if (outcome.storeKey !== null) {
          resetSeen[outcome.storeKey] = outcome.receipt;
        }
        resetReceipts.push(outcome.receipt);
        if (outcome.shouldTransitionToL2) {
          const beforeReset = state;
          estopLatched = false;
          state = 'L2_VLA_UNDERRUN';
          underrunStartS = nowS;
          cmdDq = 0;
          kpScale = 1.0;
          kdScale = SAFETY_CONFIG.underrunKdScale;
          lastReason = 'reset_to_l2_hold';
          // Best-practice safety: flush pre-E-stop chunk buffer on reset and
          // wait in L2 until a fresh valid chunk is published.
          slots[readIdx].valid = false;
          newFlag = false;
          vlaHoldUntilReset = false;
          recordTransition(
            nowS,
            beforeReset,
            state,
            lastReason,
            false,
            null,
            null,
            0,
          );
          // Start a fresh recovery VLA inference immediately.
          const recDurMs = roundNum(
            sampleTailMs(vlaBaseMs, Math.min(netJitterMs, 20), rng),
            1,
          );
          inFlightJob = {
            id: nextJobId++,
            tTriggerS: nowS,
            tObsS: roundNum(Math.max(0, nowS - SENSOR_CAPTURE_LAG_S), 4),
            tFinishS: roundNum(nowS + Math.max(0.06, recDurMs / 1000), 4),
            durationMs: recDurMs,
            isNan: false,
            status: 'ok',
          };
        }
      }
    }

    // -----------------------------------------------------------------------
    // 4) VLA async producer (50 Hz action chunks + Triple-Buffer SPSC write)
    // -----------------------------------------------------------------------
    const activeSlot = slots[readIdx];
    const activeChunkAgeSteps = activeSlot.valid
      ? Math.max(0, Math.floor((nowS - activeSlot.tTriggerS) / dtVla))
      : H;
    const preObsAge = activeSlot.valid
      ? computeAgeS(nowS, activeSlot.tObsS, SAFETY_CONFIG.maxFutureSkewS)
      : null;

    // Extended outage fault
    if (config.faults.vlaLongOutage && nowS >= VLA_OUTAGE_START_S) {
      inFlightJob = null;
      if (!outageLogged) {
        outageLogged = true;
        vlaJobs.push({
          id: nextJobId++,
          tTriggerS: nowS,
          tObsS: nowS,
          tPublishS: SIM_DURATION_S,
          durationMs: roundNum((SIM_DURATION_S - nowS) * 1000, 1),
          delayStepsD: Math.floor(((SIM_DURATION_S - nowS) * 1000) / 20),
          sTrigger,
          horizonH: H,
          slotIdx: writeIdx,
          status: 'timeout',
          spscSwap: false,
        });
      }
    } else if (
      config.faults.vlaStall &&
      !stallLogged &&
      nowS >= VLA_STALL_TRIGGER_S
    ) {
      stallWindowActive = true;
      stallLogged = true;
      const baseObsS = activeSlot.valid ? activeSlot.tObsS : nowS;
      // Guarantee visible L2 hold (~0.28 s < 0.40 s max_underrun_s) then recover cleanly.
      stallReleaseS = roundNum(
        Math.min(SIM_DURATION_S - 0.5, baseObsS + SAFETY_CONFIG.maxChunkObsAgeS + 0.28),
        3,
      );
      inFlightJob = null;
      vlaJobs.push({
        id: nextJobId++,
        tTriggerS: nowS,
        tObsS: baseObsS,
        tPublishS: stallReleaseS,
        durationMs: roundNum((stallReleaseS - nowS) * 1000, 1),
        delayStepsD: Math.floor(((stallReleaseS - nowS) * 1000) / 20),
        sTrigger,
        horizonH: H,
        slotIdx: writeIdx,
        status: 'stalled',
        spscSwap: false,
      });
    } else if (stallWindowActive && nowS >= stallReleaseS) {
      stallWindowActive = false;
      // Recovery inference uses a fresh post-stall observation.
      const recSlot = slots[writeIdx];
      recSlot.seq = nextSeq++;
      recSlot.valid = true;
      recSlot.tTriggerS = nowS;
      recSlot.tObsS = roundNum(nowS - SENSOR_CAPTURE_LAG_S, 4);
      recSlot.tPublishS = nowS;
      recSlot.horizonH = H;
      recSlot.isNan = false;
      recSlot.actions = buildChunkActions(nowS, H, false);
      const prevReady = readyIdx;
      readyIdx = writeIdx;
      writeIdx = prevReady;
      newFlag = true;
      vlaJobs.push({
        id: nextJobId++,
        tTriggerS: roundNum(nowS - 0.04, 3),
        tObsS: recSlot.tObsS,
        tPublishS: nowS,
        durationMs: 40,
        delayStepsD: 2,
        sTrigger,
        horizonH: H,
        slotIdx: readyIdx,
        status: 'ok',
        spscSwap: true,
      });
    } else if (!stallWindowActive && !vlaHoldUntilReset) {
      // Complete in-flight VLA job and publish atomically into ready slot.
      if (inFlightJob !== null && nowS >= inFlightJob.tFinishS) {
        const job = inFlightJob;
        inFlightJob = null;
        const wSlot = slots[writeIdx];
        wSlot.seq = nextSeq++;
        wSlot.valid = true;
        wSlot.tTriggerS = job.tTriggerS;
        wSlot.tObsS = job.tObsS;
        wSlot.tPublishS = nowS;
        wSlot.horizonH = H;
        wSlot.isNan = job.isNan;
        wSlot.actions = buildChunkActions(job.tTriggerS, H, job.isNan);

        const delayStepsD = Math.floor(job.durationMs / (dtVla * 1000));
        const late = delayStepsD > H - sTrigger;
        const publishedSlotIdx = writeIdx;
        const prevReady = readyIdx;
        readyIdx = writeIdx;
        writeIdx = prevReady;
        newFlag = true;

        if (!job.isNan) {
          vlaLatenciesMs.push(job.durationMs);
          vlaDelaysD.push(delayStepsD);
        }
        vlaJobs.push({
          id: job.id,
          tTriggerS: roundNum(job.tTriggerS, 3),
          tObsS: roundNum(job.tObsS, 3),
          tPublishS: roundNum(nowS, 3),
          durationMs: job.durationMs,
          delayStepsD,
          sTrigger,
          horizonH: H,
          slotIdx: publishedSlotIdx,
          status: job.isNan ? 'nan' : late ? 'late' : 'ok',
          spscSwap: true,
        });
      }

      // One-shot NaN injection fires directly near t = 2.20 s.
      if (
        config.faults.nanChunk &&
        !nanInjected &&
        nowS >= NAN_INJECT_S
      ) {
        nanInjected = true;
        inFlightJob = {
          id: nextJobId++,
          tTriggerS: roundNum(nowS - 0.04, 4),
          tObsS: roundNum(nowS - 0.055, 4),
          tFinishS: nowS,
          durationMs: 40,
          isNan: true,
          status: 'nan',
        };
      } else if (
        inFlightJob === null &&
        (!activeSlot.valid ||
          activeChunkAgeSteps >= sTrigger ||
          (preObsAge !== null && preObsAge > SAFETY_CONFIG.maxChunkObsAgeS * 0.72))
      ) {
        const durMs = roundNum(sampleTailMs(vlaBaseMs, netJitterMs, rng), 1);
        inFlightJob = {
          id: nextJobId++,
          tTriggerS: nowS,
          tObsS: roundNum(Math.max(0, nowS - SENSOR_CAPTURE_LAG_S), 4),
          tFinishS: roundNum(nowS + durMs / 1000, 4),
          durationMs: durMs,
          isNan: false,
          status: 'ok',
        };
      }
    }

    // -----------------------------------------------------------------------
    // 5) 500 Hz PD consumer: Wait-free Triple-Buffer SPSC acquire
    // -----------------------------------------------------------------------
    if (newFlag) {
      const prevRead = readIdx;
      readIdx = readyIdx;
      readyIdx = prevRead;
      newFlag = false;
      spscSwapCount += 1;
    }

    // Sample conceptual 500 Hz execution-path latency per Eq. (tri-rate-jitter-budget).
    const schedNoise =
      pdJitterMs > 0
        ? (rng() > 0.92 ? 0.65 + 0.35 * rng() : rng() * 0.55) * pdJitterMs
        : 0;
    const tCtrlMs = roundNum(
      PD_BUDGET_MODEL.baseSchedMs +
        schedNoise +
        PD_BUDGET_MODEL.ipcMs +
        PD_BUDGET_MODEL.filterMs +
        PD_BUDGET_MODEL.busMs,
      3,
    );
    pdCtrlTimesMs[tick] = tCtrlMs;

    // Observation timestamp with optional fault injection
    let obsStampS: number | null = roundNum(nowS - SENSOR_CAPTURE_LAG_S, 4);
    if (nowS >= OBS_FAULT_START_S && nowS < OBS_FAULT_END_S) {
      if (config.faults.obsFault === 'stale') {
        obsStampS = roundNum(nowS - 0.3, 4); // > max_obs_age_s (0.25 s)
      } else if (config.faults.obsFault === 'future_skew') {
        obsStampS = roundNum(nowS + 0.02, 4); // > max_future_skew_s (0.005 s)
      }
    }
    const obsAgeS = computeAgeS(nowS, obsStampS, SAFETY_CONFIG.maxFutureSkewS);
    const obsAgeMs = obsAgeS === null ? null : obsAgeS * 1000;

    // Active chunk inspection
    const readSlot = slots[readIdx];
    const chunkObsAgeS = readSlot.valid
      ? computeAgeS(nowS, readSlot.tObsS, SAFETY_CONFIG.maxFutureSkewS)
      : null;
    const chunkObsAgeMs = chunkObsAgeS === null ? null : chunkObsAgeS * 1000;
    if (chunkObsAgeMs !== null && chunkObsAgeMs > maxChunkObsAgeMs) {
      maxChunkObsAgeMs = chunkObsAgeMs;
    }

    const chunkAgeSteps = readSlot.valid
      ? Math.max(0, Math.floor((nowS - readSlot.tTriggerS) / dtVla))
      : readSlot.horizonH;
    const remainingSteps = readSlot.valid
      ? Math.max(0, readSlot.horizonH - chunkAgeSteps)
      : 0;
    if (!estopLatched && remainingSteps < minRemainingSteps) {
      minRemainingSteps = remainingSteps;
    }

    const agentAgeS = computeAgeS(nowS, agentStampS, SAFETY_CONFIG.maxFutureSkewS);

    // -----------------------------------------------------------------------
    // 6) Four-level degraded safety controller step (exact Ch.13 §6.3 logic)
    // -----------------------------------------------------------------------
    if (estopLatched || state === 'L3_SAFE_DAMP_ESTOP') {
      state = 'L3_SAFE_DAMP_ESTOP';
      cmdDq = 0;
      kpScale = 0;
      kdScale = SAFETY_CONFIG.dSafeKdScale;
    } else if (obsAgeS === null || obsAgeS > SAFETY_CONFIG.maxObsAgeS) {
      estopLatched = true;
      state = 'L3_SAFE_DAMP_ESTOP';
      cmdDq = 0;
      kpScale = 0;
      kdScale = SAFETY_CONFIG.dSafeKdScale;
      lastReason =
        config.faults.obsFault === 'future_skew'
          ? 'obs_future_timestamp_fail_closed'
          : 'obs_stale_or_bad_stamp';
      recordTransition(
        nowS,
        prevState,
        state,
        lastReason,
        true,
        obsAgeMs,
        chunkObsAgeMs,
        remainingSteps,
      );
    } else if (
      readSlot.valid &&
      (readSlot.isNan ||
        readSlot.actions.length === 0 ||
        !readSlot.actions.every(isFiniteNumber))
    ) {
      estopLatched = true;
      state = 'L3_SAFE_DAMP_ESTOP';
      cmdDq = 0;
      kpScale = 0;
      kdScale = SAFETY_CONFIG.dSafeKdScale;
      lastReason = 'malformed_or_nan_action_chunk';
      recordTransition(
        nowS,
        prevState,
        state,
        lastReason,
        true,
        obsAgeMs,
        chunkObsAgeMs,
        remainingSteps,
      );
    } else {
      const stepsOk =
        readSlot.valid &&
        isValidInt(chunkAgeSteps) &&
        isValidInt(readSlot.horizonH) &&
        readSlot.horizonH > 0 &&
        chunkAgeSteps >= 0 &&
        chunkAgeSteps < readSlot.horizonH;
      const vlaUnderrun =
        !readSlot.valid ||
        chunkObsAgeS === null ||
        chunkObsAgeS > SAFETY_CONFIG.maxChunkObsAgeS ||
        !stepsOk;

      if (vlaUnderrun) {
        if (underrunStartS === null) {
          underrunStartS = nowS;
        }
        if (nowS - underrunStartS >= SAFETY_CONFIG.maxUnderrunS) {
          estopLatched = true;
          state = 'L3_SAFE_DAMP_ESTOP';
          cmdDq = 0;
          kpScale = 0;
          kdScale = SAFETY_CONFIG.dSafeKdScale;
          lastReason = 'vla_underrun_timeout';
          recordTransition(
            nowS,
            prevState,
            state,
            lastReason,
            true,
            obsAgeMs,
            chunkObsAgeMs,
            remainingSteps,
          );
        } else {
          state = 'L2_VLA_UNDERRUN';
          lastReason = 'vla_underrun_velocity_decay';
          cmdDq *= SAFETY_CONFIG.underrunVelDecay;
          cmdQ += cmdDq * dtPd;
          kpScale = 1.0;
          kdScale = SAFETY_CONFIG.underrunKdScale;
          if (prevState !== state) {
            recordTransition(
              nowS,
              prevState,
              state,
              lastReason,
              false,
              obsAgeMs,
              chunkObsAgeMs,
              remainingSteps,
            );
          }
        }
      } else {
        underrunStartS = null;
        let velScale: number;
        if (agentAgeS === null || agentAgeS > SAFETY_CONFIG.maxAgentAgeS) {
          state = 'L1_AGENT_STALE';
          velScale = SAFETY_CONFIG.agentStaleVelScale;
          lastReason = 'agent_stale_conservative_speed';
        } else {
          state = 'L0_NOMINAL';
          velScale = 1.0;
          lastReason = 'nominal';
        }

        // Upsampling linear interpolation Eq. (tri-rate-zero-order-interp)
        const kIdx = Math.min(readSlot.horizonH - 1, chunkAgeSteps);
        const kNext = Math.min(readSlot.horizonH - 1, kIdx + 1);
        const m = tick % K;
        const alphaM = (m + 1) / K;
        const qTilde =
          (1 - alphaM) * readSlot.actions[kIdx] +
          alphaM * readSlot.actions[kNext];
        const maxStep = SAFETY_CONFIG.maxJointVelRps * velScale * dtPd;
        const delta = clamp(qTilde - cmdQ, -maxStep, maxStep);
        cmdQ += delta;
        cmdDq = delta / dtPd;
        kpScale = 1.0;
        kdScale = 1.0;

        if (prevState !== state) {
          recordTransition(
            nowS,
            prevState,
            state,
            lastReason,
            false,
            obsAgeMs,
            chunkObsAgeMs,
            remainingSteps,
          );
        }
      }
    }

    stateTickCounts[state] += 1;

    // Run-length encode 500 Hz state ribbon
    if (tick > 0 && state !== lastBandState) {
      pdBands.push({
        startS: lastBandStartS,
        endS: nowS,
        state: lastBandState,
        reason: lastBandReason,
      });
      lastBandStartS = nowS;
      lastBandState = state;
      lastBandReason = lastReason;
    }

    const sample: PdSample = {
      tick,
      tS: roundNum(nowS, 3),
      state,
      qRef: roundNum(refJointPos(nowS), 4),
      qCmd: roundNum(cmdQ, 4),
      dqCmd: roundNum(cmdDq, 4),
      kpScale,
      kdScale,
      remainingSteps,
      obsAgeMs: obsAgeMs === null ? null : roundNum(obsAgeMs, 1),
      chunkObsAgeMs: chunkObsAgeMs === null ? null : roundNum(chunkObsAgeMs, 1),
      agentAgeS: agentAgeS === null ? null : roundNum(agentAgeS, 2),
      readSlot: readIdx,
      writeSlot: writeIdx,
      readySlot: readyIdx,
      newFlag,
      tCtrlMs,
    };
    fullTickSnapshots[tick] = sample;

    if (
      tick === 0 ||
      tick === TOTAL_TICKS - 1 ||
      tick % SAMPLE_STRIDE === 0 ||
      state !== prevState ||
      tickBypass
    ) {
      pdSamples.push(sample);
    }
  }

  // Finalize last state ribbon band
  pdBands.push({
    startS: lastBandStartS,
    endS: SIM_DURATION_S,
    state: lastBandState,
    reason: lastBandReason,
  });

  // Aggregate VLA latency quantiles
  const sortedVla = [...vlaLatenciesMs].sort((a, b) => a - b);
  const vlaP50 = roundNum(quantile(sortedVla, 0.5), 1);
  const vlaP95 = roundNum(quantile(sortedVla, 0.95), 1);
  const vlaP99 = roundNum(quantile(sortedVla, 0.99), 1);
  const vlaMax =
    sortedVla.length > 0 ? roundNum(sortedVla[sortedVla.length - 1], 1) : 0;
  const vlaLatency: LatencySummary = {
    count: sortedVla.length,
    p50Ms: vlaP50,
    p95Ms: vlaP95,
    p99Ms: vlaP99,
    maxMs: vlaMax,
    jitterRatioP99P50: vlaP50 > 0 ? roundNum(vlaP99 / vlaP50, 2) : 0,
  };

  // Aggregate 500 Hz control path budget per Eq. (tri-rate-jitter-budget)
  const sortedPd = [...pdCtrlTimesMs].sort((a, b) => a - b);
  const pdMin = roundNum(sortedPd[0] ?? 0, 3);
  const pdP50 = roundNum(quantile(sortedPd, 0.5), 3);
  const pdP99 = roundNum(quantile(sortedPd, 0.99), 3);
  const pdMax = roundNum(sortedPd[sortedPd.length - 1] ?? 0, 3);
  const budgetLimitMs = roundNum(
    SAFETY_CONFIG.dtPdS * 1000 - PD_BUDGET_MODEL.marginPdMs,
    3,
  );
  const jitterMs = roundNum(pdMax - pdMin, 3);
  const pdBudget: PdBudgetSummary = {
    p50Ms: pdP50,
    p99Ms: pdP99,
    maxMs: pdMax,
    minMs: pdMin,
    wcMs: pdMax,
    jitterMs,
    budgetLimitMs,
    jMaxMs: PD_BUDGET_MODEL.jMaxMs,
    budgetOk: pdMax <= budgetLimitMs,
    jitterOk: jitterMs <= PD_BUDGET_MODEL.jMaxMs,
  };

  const avgDelayStepsD =
    vlaDelaysD.length > 0
      ? roundNum(vlaDelaysD.reduce((acc, v) => acc + v, 0) / vlaDelaysD.length, 1)
      : 0;
  const maxDelayStepsD =
    vlaDelaysD.length > 0 ? Math.max(...vlaDelaysD) : 0;

  return {
    durationS: SIM_DURATION_S,
    totalTicks: TOTAL_TICKS,
    sTrigger,
    agentEvents,
    vlaJobs,
    pdBands,
    pdSamples,
    fullTickSnapshots,
    transitions,
    resetReceipts,
    stateRatios: {
      L0_NOMINAL: stateTickCounts.L0_NOMINAL / TOTAL_TICKS,
      L1_AGENT_STALE: stateTickCounts.L1_AGENT_STALE / TOTAL_TICKS,
      L2_VLA_UNDERRUN: stateTickCounts.L2_VLA_UNDERRUN / TOTAL_TICKS,
      L3_SAFE_DAMP_ESTOP: stateTickCounts.L3_SAFE_DAMP_ESTOP / TOTAL_TICKS,
    },
    vlaLatency,
    pdBudget,
    avgDelayStepsD,
    maxDelayStepsD,
    minRemainingSteps,
    maxChunkObsAgeMs: roundNum(maxChunkObsAgeMs, 1),
    spscSwapCount,
    underrunEntryCount,
    bypassEventCount,
    estopLatchedAtEnd: estopLatched,
  };
}
