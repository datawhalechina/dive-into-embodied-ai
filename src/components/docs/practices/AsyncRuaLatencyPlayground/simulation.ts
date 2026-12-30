/**
 * Pure TypeScript 1:1 deterministic mirror of
 * `codes/practices/robot-arm/async-rua-latency-sandbox/{models.py,simulator.py,run_sandbox.py}`.
 *
 * EDUCATIONAL DISCLAIMER
 * ----------------------
 * Synthetic deterministic teaching benchmark only (zero third-party dependencies).
 * All timing constants, speeds, decelerations, margins, and scenario geometries are
 * explicitly labeled SYNTHETIC TEACHING PARAMETERS. This module does NOT reproduce,
 * equate to, or impersonate official RUABench leaderboard scores, published paper
 * timings (Fast-RUA / FlashRUA / RUAcc-3D), real GPU/VLM inference latency, or
 * certified safety PLCs / hardware STO / SS1 functional safety systems.
 */

export const TEACHING_DISCLAIMER =
  'Synthetic deterministic teaching benchmark only (stdlib Python). ' +
  'All timing and kinematics parameters are educational placeholders; ' +
  'NOT equivalent to real RUABench scores, published paper timings, or ' +
  'certified functional safety / hardware STO/SS1 systems.';

export const SIDE_EFFECT_READ_ONLY = 'read_only' as const;
export const SIDE_EFFECT_REVERSIBLE = 'reversible_motion' as const;
export const SIDE_EFFECT_IRREVERSIBLE = 'irreversible_contact' as const;

export type SideEffectClass =
  | typeof SIDE_EFFECT_READ_ONLY
  | typeof SIDE_EFFECT_REVERSIBLE
  | typeof SIDE_EFFECT_IRREVERSIBLE;

export const VALID_SIDE_EFFECTS: readonly SideEffectClass[] = [
  SIDE_EFFECT_READ_ONLY,
  SIDE_EFFECT_REVERSIBLE,
  SIDE_EFFECT_IRREVERSIBLE,
];

export const VERDICT_RUNNING = 'RUNNING' as const;
export const VERDICT_PREEMPTED_SAFE = 'PREEMPTED_SAFE' as const;
export const VERDICT_UNKNOWN_STATE = 'UNKNOWN_STATE' as const;
export const VERDICT_ESTOP_LATCHED = 'ESTOP_LATCHED' as const;

export type Verdict =
  | typeof VERDICT_RUNNING
  | typeof VERDICT_PREEMPTED_SAFE
  | typeof VERDICT_UNKNOWN_STATE
  | typeof VERDICT_ESTOP_LATCHED;

export type TimingModeName =
  | 'Offline'
  | 'Online-Slow'
  | 'Online-Medium'
  | 'Online-Real-Time';

export const RUABENCH_TIMING_MODES: ReadonlyArray<readonly [TimingModeName, number]> = [
  ['Offline', 0.0],
  ['Online-Slow', 0.125],
  ['Online-Medium', 0.25],
  ['Online-Real-Time', 1.0],
];

export type PresetId =
  | 'serial_vs_async'
  | 'sudden_hazard_stop'
  | 'jitter_spike'
  | 'stale_observation';

export const EXPERIMENT_NAMES: readonly PresetId[] = [
  'serial_vs_async',
  'sudden_hazard_stop',
  'jitter_spike',
  'stale_observation',
];

export const PRESET_ORDER: readonly PresetId[] = EXPERIMENT_NAMES;

export type ProfileName =
  | 'serial_blocking'
  | 'offloaded_serial'
  | 'flash_async_decoupled';

export const PROFILE_ORDER: readonly ProfileName[] = [
  'serial_blocking',
  'offloaded_serial',
  'flash_async_decoupled',
];

export const DEFAULT_JITTER_SPIKE_S = 1.2;

export const INVALID_ACK_SAMPLES: ReadonlyArray<{
  readonly id: string;
  readonly label: string;
  readonly value: unknown;
}> = [
  {id: 'bool_false', label: 'false', value: false},
  {id: 'num_0', label: '0', value: 0},
  {id: 'num_1', label: '1', value: 1},
  {id: 'str_true', label: '"true"', value: 'true'},
  {id: 'str_false', label: '"false"', value: 'false'},
  {id: 'null', label: 'null', value: null},
  {id: 'arr_true', label: '[true]', value: [true]},
];

// ============================================================================
// Strict validation helpers (mirror of models.py)
// ============================================================================

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function requireFiniteNumber(
  value: unknown,
  name: string,
  options?: {readonly minValue?: number; readonly strictMin?: number},
): number {
  if (typeof value !== 'number') {
    throw new Error(`${name} must be a finite real number, got ${typeof value}`);
  }
  if (!Number.isFinite(value)) {
    throw new Error(`${name} must be finite, got ${String(value)}`);
  }
  if (options?.strictMin !== undefined && !(value > options.strictMin)) {
    throw new Error(`${name} must be > ${options.strictMin}, got ${value}`);
  }
  if (options?.minValue !== undefined && !(value >= options.minValue)) {
    throw new Error(`${name} must be >= ${options.minValue}, got ${value}`);
  }
  return value;
}

export function requireNonEmptyStr(value: unknown, name: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${name} must be a non-empty string`);
  }
  return value.trim();
}

export function requireSideEffect(value: unknown): SideEffectClass {
  if (typeof value !== 'string' || !(VALID_SIDE_EFFECTS as readonly string[]).includes(value)) {
    throw new Error(
      `side_effect_class must be one of ${VALID_SIDE_EFFECTS.join(', ')}, got ${String(value)}`,
    );
  }
  return value as SideEffectClass;
}

/** Python-style round-half-to-even (banker's rounding). */
export function roundHalfEven(x: number): number {
  if (!Number.isFinite(x)) {
    throw new Error(`Expected finite number, got ${String(x)}`);
  }
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const floor = Math.floor(ax);
  const frac = ax - floor;
  if (Math.abs(frac - 0.5) <= 1e-12) {
    const rounded = floor % 2 === 0 ? floor : floor + 1;
    const out = sign * rounded;
    return Object.is(out, -0) ? 0 : out;
  }
  const out = sign * Math.round(ax);
  return Object.is(out, -0) ? 0 : out;
}

export function round6(x: number): number {
  if (!Number.isFinite(x)) {
    throw new Error(`Expected finite number, got ${String(x)}`);
  }
  const scaled = x * 1e6;
  const out = roundHalfEven(scaled) / 1e6;
  return Object.is(out, -0) ? 0 : out;
}

export function _quantizeTicks(durationS: number, dtS: number): number {
  return Math.max(0, roundHalfEven(durationS / dtS));
}

export function _advanceBrakingStep(
  x: number,
  v: number,
  aBrake: number,
  dt: number,
): readonly [number, number] {
  if (v <= 0.0) {
    return [x, 0.0];
  }
  const tStop = v / aBrake;
  if (tStop <= dt) {
    return [x + 0.5 * v * tStop, 0.0];
  }
  return [x + v * dt - 0.5 * aBrake * dt * dt, v - aBrake * dt];
}

// ============================================================================
// SchedulerProfile & canonical synthetic profiles
// ============================================================================

export interface SchedulerProfileInput {
  readonly name: ProfileName | string;
  readonly label: string;
  readonly t_cap_s: number;
  readonly t_geom_s: number;
  readonly t_think_s: number;
  readonly t_gen_s: number;
  readonly t_guard_s: number;
  readonly t_exec_s: number;
  readonly async_preempt: boolean;
  readonly spotter_enabled: boolean;
  readonly spotter_frame_age_s?: number;
  readonly tau_spot_s?: number;
  readonly tau_preempt_s?: number;
  readonly max_frame_age_s?: number;
  readonly max_spotter_latency_s?: number;
  readonly tau_act_s?: number;
  readonly dispatch_overhead_s?: number;
}

export class SchedulerProfile {
  readonly name: ProfileName;
  readonly label: string;
  readonly t_cap_s: number;
  readonly t_geom_s: number;
  readonly t_think_s: number;
  readonly t_gen_s: number;
  readonly t_guard_s: number;
  readonly t_exec_s: number;
  readonly async_preempt: boolean;
  readonly spotter_enabled: boolean;
  readonly spotter_frame_age_s: number;
  readonly tau_spot_s: number;
  readonly tau_preempt_s: number;
  readonly max_frame_age_s: number;
  readonly max_spotter_latency_s: number;
  readonly tau_act_s: number;
  readonly dispatch_overhead_s: number;

  constructor(input: SchedulerProfileInput) {
    this.name = requireNonEmptyStr(input.name, 'name') as ProfileName;
    this.label = requireNonEmptyStr(input.label, 'label');
    this.t_cap_s = requireFiniteNumber(input.t_cap_s, 't_cap_s', {minValue: 0.0});
    this.t_geom_s = requireFiniteNumber(input.t_geom_s, 't_geom_s', {minValue: 0.0});
    this.t_think_s = requireFiniteNumber(input.t_think_s, 't_think_s', {minValue: 0.0});
    this.t_gen_s = requireFiniteNumber(input.t_gen_s, 't_gen_s', {minValue: 0.0});
    this.t_guard_s = requireFiniteNumber(input.t_guard_s, 't_guard_s', {minValue: 0.0});
    this.t_exec_s = requireFiniteNumber(input.t_exec_s, 't_exec_s', {minValue: 0.0});
    this.spotter_frame_age_s = requireFiniteNumber(
      input.spotter_frame_age_s ?? 0.0,
      'spotter_frame_age_s',
      {minValue: 0.0},
    );
    this.tau_spot_s = requireFiniteNumber(input.tau_spot_s ?? 0.0, 'tau_spot_s', {minValue: 0.0});
    this.tau_preempt_s = requireFiniteNumber(input.tau_preempt_s ?? 0.0, 'tau_preempt_s', {
      minValue: 0.0,
    });
    this.max_frame_age_s = requireFiniteNumber(
      input.max_frame_age_s ?? 0.25,
      'max_frame_age_s',
      {strictMin: 0.0},
    );
    this.max_spotter_latency_s = requireFiniteNumber(
      input.max_spotter_latency_s ?? 0.15,
      'max_spotter_latency_s',
      {strictMin: 0.0},
    );
    this.tau_act_s = requireFiniteNumber(input.tau_act_s ?? 0.02, 'tau_act_s', {minValue: 0.0});
    this.dispatch_overhead_s = requireFiniteNumber(
      input.dispatch_overhead_s ?? 0.0,
      'dispatch_overhead_s',
      {minValue: 0.0},
    );
    if (typeof input.async_preempt !== 'boolean') {
      throw new Error('async_preempt must be a bool');
    }
    if (typeof input.spotter_enabled !== 'boolean') {
      throw new Error('spotter_enabled must be a bool');
    }
    if (input.async_preempt && !input.spotter_enabled) {
      throw new Error('async_preempt=true requires spotter_enabled=true');
    }
    this.async_preempt = input.async_preempt;
    this.spotter_enabled = input.spotter_enabled;
  }

  get agent_wait_s(): number {
    return this.t_cap_s + this.t_geom_s + this.t_think_s + this.t_gen_s + this.t_guard_s;
  }

  get turn_latency_s(): number {
    return this.agent_wait_s + this.t_exec_s;
  }

  get nominal_stop_path_s(): number {
    if (this.async_preempt) {
      return this.spotter_frame_age_s + this.tau_spot_s + this.tau_preempt_s;
    }
    return this.agent_wait_s;
  }

  toDict(): Record<string, unknown> {
    return {
      name: this.name,
      label: this.label,
      t_cap_s: this.t_cap_s,
      t_geom_s: this.t_geom_s,
      t_think_s: this.t_think_s,
      t_gen_s: this.t_gen_s,
      t_guard_s: this.t_guard_s,
      t_exec_s: this.t_exec_s,
      agent_wait_s: this.agent_wait_s,
      turn_latency_s: this.turn_latency_s,
      async_preempt: this.async_preempt,
      spotter_enabled: this.spotter_enabled,
      spotter_frame_age_s: this.spotter_frame_age_s,
      tau_spot_s: this.tau_spot_s,
      tau_preempt_s: this.tau_preempt_s,
      max_frame_age_s: this.max_frame_age_s,
      max_spotter_latency_s: this.max_spotter_latency_s,
      tau_act_s: this.tau_act_s,
      dispatch_overhead_s: this.dispatch_overhead_s,
    };
  }
}

export function defaultProfiles(): Record<ProfileName, SchedulerProfile> {
  return {
    serial_blocking: new SchedulerProfile({
      name: 'serial_blocking',
      label: 'Architecture A: Serial Blocking RUA (synthetic baseline)',
      t_cap_s: 0.02,
      t_geom_s: 0.4,
      t_think_s: 0.8,
      t_gen_s: 0.3,
      t_guard_s: 0.01,
      t_exec_s: 0.25,
      async_preempt: false,
      spotter_enabled: false,
      tau_act_s: 0.02,
    }),
    offloaded_serial: new SchedulerProfile({
      name: 'offloaded_serial',
      label: 'Architecture B: 3D Offloaded + Concise Serial RUA (synthetic)',
      t_cap_s: 0.02,
      t_geom_s: 0.05,
      t_think_s: 0.22,
      t_gen_s: 0.08,
      t_guard_s: 0.01,
      t_exec_s: 0.2,
      async_preempt: false,
      spotter_enabled: false,
      tau_act_s: 0.02,
    }),
    flash_async_decoupled: new SchedulerProfile({
      name: 'flash_async_decoupled',
      label: 'Architecture C: Async Action-Stop Decoupled RUA + QuickSpotter (synthetic)',
      t_cap_s: 0.02,
      t_geom_s: 0.05,
      t_think_s: 0.45,
      t_gen_s: 0.1,
      t_guard_s: 0.01,
      t_exec_s: 0.06,
      async_preempt: true,
      spotter_enabled: true,
      spotter_frame_age_s: 0.02,
      tau_spot_s: 0.03,
      tau_preempt_s: 0.01,
      max_frame_age_s: 0.25,
      max_spotter_latency_s: 0.15,
      tau_act_s: 0.02,
      dispatch_overhead_s: 0.08,
    }),
  };
}

/**
 * Applies interactive inference scaling (0.50x–2.00x) and frame-age limit override.
 * At inferenceScale === 1.0 and default maxFrameAgeS, returns the exact baseline profile
 * without multiplication drift so default presets remain bit-aligned with Python.
 */
export function buildScaledProfile(
  base: SchedulerProfile,
  opts: {readonly inferenceScale?: number; readonly maxFrameAgeS?: number},
): SchedulerProfile {
  const scale = requireFiniteNumber(opts.inferenceScale ?? 1.0, 'inferenceScale', {strictMin: 0.0});
  const maxAge = requireFiniteNumber(opts.maxFrameAgeS ?? base.max_frame_age_s, 'maxFrameAgeS', {
    strictMin: 0.0,
  });
  if (scale === 1.0 && maxAge === base.max_frame_age_s) {
    return base;
  }
  return new SchedulerProfile({
    name: base.name,
    label: base.label,
    t_cap_s: base.t_cap_s,
    t_geom_s: scale === 1.0 ? base.t_geom_s : round6(base.t_geom_s * scale),
    t_think_s: scale === 1.0 ? base.t_think_s : round6(base.t_think_s * scale),
    t_gen_s: scale === 1.0 ? base.t_gen_s : round6(base.t_gen_s * scale),
    t_guard_s: base.t_guard_s,
    t_exec_s: base.t_exec_s,
    async_preempt: base.async_preempt,
    spotter_enabled: base.spotter_enabled,
    spotter_frame_age_s: base.spotter_frame_age_s,
    tau_spot_s: base.tau_spot_s,
    tau_preempt_s: base.tau_preempt_s,
    max_frame_age_s: maxAge,
    max_spotter_latency_s: base.max_spotter_latency_s,
    tau_act_s: base.tau_act_s,
    dispatch_overhead_s: base.dispatch_overhead_s,
  });
}

// ============================================================================
// Core analytical equations (mirror of models.py)
// ============================================================================

export interface TurnLatencyBreakdown {
  readonly t_cap_s: number;
  readonly t_geom_s: number;
  readonly t_think_s: number;
  readonly t_gen_s: number;
  readonly t_guard_s: number;
  readonly t_exec_s: number;
  readonly jitter_s: number;
  readonly agent_wait_s: number;
  readonly t_turn_s: number;
}

export function computeTurnLatency(
  profile: SchedulerProfile,
  jitterS = 0.0,
): TurnLatencyBreakdown {
  if (!(profile instanceof SchedulerProfile)) {
    throw new Error('Expected SchedulerProfile instance');
  }
  const jit = requireFiniteNumber(jitterS, 'jitter_s', {minValue: 0.0});
  const waitS = profile.agent_wait_s + jit;
  const totalS = waitS + profile.t_exec_s;
  return {
    t_cap_s: profile.t_cap_s,
    t_geom_s: profile.t_geom_s,
    t_think_s: profile.t_think_s,
    t_gen_s: profile.t_gen_s,
    t_guard_s: profile.t_guard_s,
    t_exec_s: profile.t_exec_s,
    jitter_s: jit,
    agent_wait_s: waitS,
    t_turn_s: totalS,
  };
}

export function computeIdleSimDrift(gamma: number, agentWaitS: number): number {
  const g = requireFiniteNumber(gamma, 'gamma', {minValue: 0.0});
  const w = requireFiniteNumber(agentWaitS, 'agent_wait_s', {minValue: 0.0});
  return g * w;
}

export interface StoppingEnvelope {
  readonly speed_mps: number;
  readonly reaction_latency_s: number;
  readonly a_brake_mps2: number;
  readonly reaction_distance_m: number;
  readonly braking_distance_m: number;
  readonly stopping_distance_m: number;
  readonly braking_time_s: number;
}

export function computeStoppingDistance(
  speedMps: number,
  reactionLatencyS: number,
  aBrakeMps2: number,
): StoppingEnvelope {
  const v = requireFiniteNumber(speedMps, 'speed_mps', {minValue: 0.0});
  const tau = requireFiniteNumber(reactionLatencyS, 'reaction_latency_s', {minValue: 0.0});
  const a = requireFiniteNumber(aBrakeMps2, 'a_brake_mps2', {strictMin: 0.0});
  const dReact = v * tau;
  const dBrake = (v * v) / (2.0 * a);
  const tBrake = v / a;
  return {
    speed_mps: v,
    reaction_latency_s: tau,
    a_brake_mps2: a,
    reaction_distance_m: dReact,
    braking_distance_m: dBrake,
    stopping_distance_m: dReact + dBrake,
    braking_time_s: tBrake,
  };
}

export interface PreemptMarginResult {
  readonly total_delay_s: number;
  readonly time_budget_ok: boolean;
  readonly stopping_distance_m: number;
  readonly space_budget_ok: boolean;
  readonly remaining_margin_m: number;
  readonly all_ok: boolean;
}

export function checkPreemptMargin(args: {
  readonly v_rel_mps: number;
  readonly frame_age_s: number;
  readonly tau_spot_s: number;
  readonly tau_preempt_s: number;
  readonly a_brake_mps2: number;
  readonly tau_react_max_s: number;
  readonly r_margin_m: number;
  readonly tau_act_s?: number;
}): PreemptMarginResult {
  const v = requireFiniteNumber(args.v_rel_mps, 'v_rel_mps', {minValue: 0.0});
  const aSpot = requireFiniteNumber(args.frame_age_s, 'frame_age_s', {minValue: 0.0});
  const tSpot = requireFiniteNumber(args.tau_spot_s, 'tau_spot_s', {minValue: 0.0});
  const tPre = requireFiniteNumber(args.tau_preempt_s, 'tau_preempt_s', {minValue: 0.0});
  const tAct = requireFiniteNumber(args.tau_act_s ?? 0.0, 'tau_act_s', {minValue: 0.0});
  const aDec = requireFiniteNumber(args.a_brake_mps2, 'a_brake_mps2', {strictMin: 0.0});
  const tMax = requireFiniteNumber(args.tau_react_max_s, 'tau_react_max_s', {strictMin: 0.0});
  const rMar = requireFiniteNumber(args.r_margin_m, 'r_margin_m', {minValue: 0.0});

  const totalDelay = aSpot + tSpot + tPre + tAct;
  const env = computeStoppingDistance(v, totalDelay, aDec);
  const timeOk = totalDelay <= tMax;
  const spaceOk = env.stopping_distance_m <= rMar;
  return {
    total_delay_s: totalDelay,
    time_budget_ok: timeOk,
    stopping_distance_m: env.stopping_distance_m,
    space_budget_ok: spaceOk,
    remaining_margin_m: rMar - env.stopping_distance_m,
    all_ok: timeOk && spaceOk,
  };
}

export type GateReason =
  | 'OK'
  | 'INVALID_TELEMETRY'
  | 'FRAME_STAMP_FUTURE'
  | 'FRAME_STALE'
  | 'INVALID_SPOTTER_LATENCY'
  | 'SPOTTER_LATENCY_EXCEEDED'
  | 'QUICK_SPOTTER_PREEMPT'
  | 'SYNC_PLANNER_STOP';

export interface GateDecision {
  readonly ok: boolean;
  readonly reason: GateReason;
  readonly action: 'CONTINUE' | 'SAFE_STOP';
  readonly frame_age_s: number | null;
}

export function checkSpotterGate(args: {
  readonly t_mono: unknown;
  readonly t_frame_stamp: unknown;
  readonly spotter_latency_s: unknown;
  readonly max_frame_age_s?: number;
  readonly max_spotter_latency_s?: number;
}): GateDecision {
  const maxAge = requireFiniteNumber(args.max_frame_age_s ?? 0.25, 'max_frame_age_s', {
    strictMin: 0.0,
  });
  const maxLat = requireFiniteNumber(
    args.max_spotter_latency_s ?? 0.15,
    'max_spotter_latency_s',
    {strictMin: 0.0},
  );

  if (
    !(
      isFiniteNumber(args.t_mono) &&
      isFiniteNumber(args.t_frame_stamp) &&
      isFiniteNumber(args.spotter_latency_s)
    )
  ) {
    return {ok: false, reason: 'INVALID_TELEMETRY', action: 'SAFE_STOP', frame_age_s: null};
  }

  const now = args.t_mono;
  const stamp = args.t_frame_stamp;
  const lat = args.spotter_latency_s;
  const age = now - stamp;
  if (age < 0.0) {
    return {ok: false, reason: 'FRAME_STAMP_FUTURE', action: 'SAFE_STOP', frame_age_s: age};
  }
  if (age > maxAge) {
    return {ok: false, reason: 'FRAME_STALE', action: 'SAFE_STOP', frame_age_s: age};
  }
  if (lat < 0.0) {
    return {ok: false, reason: 'INVALID_SPOTTER_LATENCY', action: 'SAFE_STOP', frame_age_s: age};
  }
  if (lat > maxLat) {
    return {ok: false, reason: 'SPOTTER_LATENCY_EXCEEDED', action: 'SAFE_STOP', frame_age_s: age};
  }
  return {ok: true, reason: 'OK', action: 'CONTINUE', frame_age_s: age};
}

// ============================================================================
// SafetyInterlock (mirror of models.py)
// ============================================================================

export interface ResetReceipt {
  readonly idempotency_key: string;
  readonly accepted: boolean;
  readonly replayed: boolean;
  readonly verdict_after: Verdict;
  readonly reason: string;
}

export class SafetyInterlock {
  private _estopLatched = false;
  private _unknownState = false;
  private _preemptCount = 0;
  private _bypassStopCount = 0;
  private _lastReason = 'init';
  private _resetLedger = new Map<string, ResetReceipt>();

  get estop_latched(): boolean {
    return this._estopLatched;
  }

  get unknown_state(): boolean {
    return this._unknownState;
  }

  get bypass_stop_count(): number {
    return this._bypassStopCount;
  }

  get preempt_count(): number {
    return this._preemptCount;
  }

  get last_reason(): string {
    return this._lastReason;
  }

  get ledger_keys(): readonly string[] {
    return Array.from(this._resetLedger.keys());
  }

  verdict(): Verdict {
    if (this._estopLatched) return VERDICT_ESTOP_LATCHED;
    if (this._unknownState) return VERDICT_UNKNOWN_STATE;
    if (this._preemptCount > 0) return VERDICT_PREEMPTED_SAFE;
    return VERDICT_RUNNING;
  }

  /** Unconditionally bypass throttling and idempotency caches (cache=False). */
  bypassStop(
    reason: string,
    options?: {readonly side_effect_class?: SideEffectClass; readonly latch_estop?: boolean},
  ): Verdict {
    const cleanReason = requireNonEmptyStr(reason, 'reason');
    const effect = requireSideEffect(options?.side_effect_class ?? SIDE_EFFECT_REVERSIBLE);
    const latchEstop = options?.latch_estop ?? false;
    if (typeof latchEstop !== 'boolean') {
      throw new Error('latch_estop must be a bool');
    }

    this._bypassStopCount += 1;
    this._preemptCount += 1;
    this._lastReason = cleanReason;
    if (latchEstop) {
      this._estopLatched = true;
    }
    if (effect === SIDE_EFFECT_IRREVERSIBLE) {
      this._unknownState = true;
    }
    return this.verdict();
  }

  allowAction(sideEffectClass: SideEffectClass): boolean {
    const effect = requireSideEffect(sideEffectClass);
    if (this._estopLatched) return false;
    if (this._unknownState && effect !== SIDE_EFFECT_READ_ONLY) return false;
    return true;
  }

  resolveUnknownState(freshObsOk: unknown): boolean {
    if (this._estopLatched) return false;
    if (freshObsOk !== true) return false;
    this._unknownState = false;
    this._lastReason = 'unknown_state_resolved';
    return true;
  }

  resetEstop(args: {
    readonly idempotency_key: string;
    readonly operator_ack: unknown;
    readonly faults_cleared?: unknown;
  }): ResetReceipt {
    const key = requireNonEmptyStr(args.idempotency_key, 'idempotency_key');
    const prev = this._resetLedger.get(key);
    if (prev) {
      return {
        idempotency_key: prev.idempotency_key,
        accepted: prev.accepted,
        replayed: true,
        verdict_after: prev.verdict_after,
        reason: prev.reason,
      };
    }

    const faultsCleared = args.faults_cleared === undefined ? true : args.faults_cleared;
    let receipt: ResetReceipt;
    if (args.operator_ack !== true) {
      receipt = {
        idempotency_key: key,
        accepted: false,
        replayed: false,
        verdict_after: this.verdict(),
        reason: 'operator_ack_not_strict_true',
      };
    } else if (faultsCleared !== true) {
      receipt = {
        idempotency_key: key,
        accepted: false,
        replayed: false,
        verdict_after: this.verdict(),
        reason: 'faults_not_cleared',
      };
    } else {
      this._estopLatched = false;
      this._preemptCount = 0;
      this._lastReason = 'estop_reset_accepted';
      receipt = {
        idempotency_key: key,
        accepted: true,
        replayed: false,
        verdict_after: this.verdict(),
        reason: 'reset_accepted',
      };
    }

    this._resetLedger.set(key, receipt);
    return receipt;
  }
}

// ============================================================================
// SandboxConfig & TraceRecord (mirror of simulator.py)
// ============================================================================

export interface SandboxConfig {
  readonly dt_s: number;
  readonly v_cruise_mps: number;
  readonly a_brake_mps2: number;
  readonly max_sim_time_s: number;
  readonly intercept_tol_m: number;
  readonly target_start_m: number;
  readonly target_speed_mps: number;
  readonly target_exit_m: number;
  readonly hazard_trigger_s: number;
  readonly hazard_x_m: number;
}

export const DEFAULT_SANDBOX_CONFIG: SandboxConfig = {
  dt_s: 0.01,
  v_cruise_mps: 0.4,
  a_brake_mps2: 1.6,
  max_sim_time_s: 12.0,
  intercept_tol_m: 0.035,
  target_start_m: 0.3,
  target_speed_mps: 0.05,
  target_exit_m: 0.85,
  hazard_trigger_s: 0.5,
  hazard_x_m: 0.36,
};

export function createSandboxConfig(overrides?: Partial<SandboxConfig>): SandboxConfig {
  const raw = {...DEFAULT_SANDBOX_CONFIG, ...overrides};
  const cfg: SandboxConfig = {
    dt_s: requireFiniteNumber(raw.dt_s, 'dt_s', {strictMin: 0.0}),
    v_cruise_mps: requireFiniteNumber(raw.v_cruise_mps, 'v_cruise_mps', {strictMin: 0.0}),
    a_brake_mps2: requireFiniteNumber(raw.a_brake_mps2, 'a_brake_mps2', {strictMin: 0.0}),
    max_sim_time_s: requireFiniteNumber(raw.max_sim_time_s, 'max_sim_time_s', {strictMin: 0.0}),
    intercept_tol_m: requireFiniteNumber(raw.intercept_tol_m, 'intercept_tol_m', {strictMin: 0.0}),
    target_start_m: requireFiniteNumber(raw.target_start_m, 'target_start_m', {strictMin: 0.0}),
    target_speed_mps: requireFiniteNumber(raw.target_speed_mps, 'target_speed_mps', {
      minValue: 0.0,
    }),
    target_exit_m: requireFiniteNumber(raw.target_exit_m, 'target_exit_m', {strictMin: 0.0}),
    hazard_trigger_s: requireFiniteNumber(raw.hazard_trigger_s, 'hazard_trigger_s', {
      minValue: 0.0,
    }),
    hazard_x_m: requireFiniteNumber(raw.hazard_x_m, 'hazard_x_m', {strictMin: 0.0}),
  };
  if (cfg.target_exit_m <= cfg.target_start_m) {
    throw new Error('target_exit_m must be > target_start_m');
  }
  return cfg;
}

export type TracePhase =
  | 'agent_wait_idle'
  | 'sync_exec'
  | 'primitive_dispatch'
  | 'async_micro_action'
  | 'cruise'
  | 'reaction_coast'
  | 'braking'
  | 'stale_frame'
  | 'missing_stamp'
  | 'future_stamp'
  | 'spotter_timeout';

export interface TraceRecord {
  readonly experiment: string;
  readonly profile: ProfileName;
  readonly tick: number;
  readonly sim_time_s: number;
  readonly wall_time_s: number;
  readonly gamma: number;
  readonly phase: TracePhase;
  readonly x_ee_m: number;
  readonly v_ee_mps: number;
  readonly x_ref_m: number;
  readonly idle_sim_drift_s: number;
  readonly gate_reason: string;
  readonly verdict: Verdict;
}

function roundMetricsDeep<T>(value: T): T {
  if (typeof value === 'number') {
    return round6(value) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map(item => roundMetricsDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = roundMetricsDeep(v);
    }
    return out as T;
  }
  return value;
}

// ============================================================================
// Core simulation functions (mirror of simulator.py)
// ============================================================================

export interface MovingTargetSummary {
  readonly profile: ProfileName;
  readonly timing_mode?: TimingModeName;
  readonly gamma: number;
  readonly planner_jitter_s: number;
  readonly intercepted: boolean;
  readonly target_escaped: boolean;
  readonly turns: number;
  readonly sim_time_s: number;
  readonly wall_time_s: number;
  readonly idle_sim_drift_s: number;
  readonly final_ee_m: number;
  readonly final_target_m: number;
  readonly final_tracking_error_m: number;
  readonly turn_breakdown_s: TurnLatencyBreakdown;
}

export function simulateMovingTarget(
  profile: SchedulerProfile,
  gamma: number,
  cfg?: SandboxConfig,
  opts?: {
    readonly planner_jitter_s?: number;
    readonly experiment_name?: string;
    readonly record_trace?: boolean;
  },
): {readonly summary: MovingTargetSummary; readonly trace: TraceRecord[]} {
  const c = cfg ?? DEFAULT_SANDBOX_CONFIG;
  const g = requireFiniteNumber(gamma, 'gamma', {minValue: 0.0});
  const jit = requireFiniteNumber(opts?.planner_jitter_s ?? 0.0, 'planner_jitter_s', {
    minValue: 0.0,
  });
  const experimentName = opts?.experiment_name ?? 'serial_vs_async';
  const recordTrace = opts?.record_trace ?? true;
  const breakdown = computeTurnLatency(profile, jit);

  const dt = c.dt_s;
  let xEe = 0.0;
  let vEe = 0.0;
  let xTarget = c.target_start_m;
  let simT = 0.0;
  let wallT = 0.0;
  let idleDriftS = 0.0;
  let turns = 0;
  let tick = 0;
  let intercepted = false;
  let escaped = false;
  const trace: TraceRecord[] = [];

  const log = (
    phase: TracePhase,
    gateReason = 'OK',
    verdict: Verdict = VERDICT_RUNNING,
  ): void => {
    if (recordTrace) {
      trace.push({
        experiment: experimentName,
        profile: profile.name,
        tick,
        sim_time_s: round6(simT),
        wall_time_s: round6(wallT),
        gamma: g,
        phase,
        x_ee_m: round6(xEe),
        v_ee_mps: round6(vEe),
        x_ref_m: round6(xTarget),
        idle_sim_drift_s: round6(idleDriftS),
        gate_reason: gateReason,
        verdict,
      });
    }
  };

  if (!profile.async_preempt) {
    const execTicks = Math.max(1, _quantizeTicks(profile.t_exec_s, dt));
    while (simT < c.max_sim_time_s && !intercepted && !escaped) {
      turns += 1;
      const xSeen = xTarget;
      const waitS = breakdown.agent_wait_s;
      wallT += waitS;
      const drift = computeIdleSimDrift(g, waitS);
      idleDriftS += drift;
      simT += drift;
      xTarget += c.target_speed_mps * drift;
      vEe = 0.0;
      tick += 1;
      log('agent_wait_idle');

      if (xTarget > c.target_exit_m) {
        escaped = true;
        break;
      }

      for (let i = 0; i < execTicks; i++) {
        const gap = xSeen - xEe;
        if (Math.abs(gap) <= 1e-9) {
          vEe = 0.0;
        } else {
          const step = Math.max(-c.v_cruise_mps * dt, Math.min(c.v_cruise_mps * dt, gap));
          vEe = step / dt;
          xEe += step;
        }
        simT += dt;
        wallT += dt;
        xTarget += c.target_speed_mps * dt;
        tick += 1;
        log('sync_exec');

        if (Math.abs(xTarget - xEe) <= c.intercept_tol_m) {
          intercepted = true;
          break;
        }
        if (xTarget > c.target_exit_m) {
          escaped = true;
          break;
        }
      }
    }
  } else {
    turns = 1;
    const dispatchWait = profile.dispatch_overhead_s;
    wallT += dispatchWait;
    const drift = computeIdleSimDrift(g, dispatchWait);
    idleDriftS += drift;
    simT += drift;
    xTarget += c.target_speed_mps * drift;
    tick += 1;
    log('primitive_dispatch');

    const microTicks = Math.max(1, _quantizeTicks(profile.t_exec_s, dt));
    while (simT < c.max_sim_time_s && !intercepted && !escaped) {
      const xSeen = xTarget;
      for (let i = 0; i < microTicks; i++) {
        const gap = xSeen - xEe;
        if (gap > c.intercept_tol_m * 0.2) {
          vEe = Math.min(c.v_cruise_mps, gap / dt);
        } else if (gap < -c.intercept_tol_m * 0.2) {
          vEe = Math.max(-c.v_cruise_mps, gap / dt);
        } else {
          vEe = 0.0;
        }
        xEe += vEe * dt;
        simT += dt;
        wallT += dt;
        xTarget += c.target_speed_mps * dt;
        tick += 1;
        log('async_micro_action');

        if (Math.abs(xTarget - xEe) <= c.intercept_tol_m) {
          intercepted = true;
          break;
        }
        if (xTarget > c.target_exit_m) {
          escaped = true;
          break;
        }
      }
      turns += 1;
    }
  }

  const summary = roundMetricsDeep<MovingTargetSummary>({
    profile: profile.name,
    gamma: g,
    planner_jitter_s: jit,
    intercepted,
    target_escaped: escaped,
    turns,
    sim_time_s: simT,
    wall_time_s: wallT,
    idle_sim_drift_s: idleDriftS,
    final_ee_m: xEe,
    final_target_m: xTarget,
    final_tracking_error_m: Math.abs(xTarget - xEe),
    turn_breakdown_s: breakdown,
  });

  return {summary, trace};
}

export interface HazardStopSummary {
  readonly profile: ProfileName;
  readonly experiment: string;
  readonly planner_jitter_s: number;
  readonly reaction_latency_s: number;
  readonly reaction_distance_m: number;
  readonly braking_distance_m: number;
  readonly stopping_distance_m: number;
  readonly closed_form_stopping_distance_m: number;
  readonly closed_form_braking_distance_m: number;
  readonly x_at_hazard_m: number;
  readonly x_stop_m: number;
  readonly hazard_x_m: number;
  readonly overshoot_m: number;
  readonly hazard_violated: boolean;
  readonly stale_stop_events: number;
  readonly gate_reason: string;
  readonly verdict: Verdict;
  readonly bypass_stop_count: number;
  readonly preempt_margin_all_ok: boolean;
}

export function simulateHazardStop(
  profile: SchedulerProfile,
  cfg?: SandboxConfig,
  opts?: {
    readonly planner_jitter_s?: number;
    readonly experiment_name?: string;
    readonly spotter_frame_age_override_s?: number | null;
    readonly spotter_latency_override_s?: number | null;
    readonly spotter_stamp_missing?: boolean;
    readonly side_effect_class?: SideEffectClass;
    readonly record_trace?: boolean;
  },
): {
  readonly summary: HazardStopSummary;
  readonly marginCheck: PreemptMarginResult;
  readonly trace: TraceRecord[];
} {
  const c = cfg ?? DEFAULT_SANDBOX_CONFIG;
  const jit = requireFiniteNumber(opts?.planner_jitter_s ?? 0.0, 'planner_jitter_s', {
    minValue: 0.0,
  });
  const experimentName = opts?.experiment_name ?? 'sudden_hazard_stop';
  const sideEffectClass = opts?.side_effect_class ?? SIDE_EFFECT_REVERSIBLE;
  const recordTrace = opts?.record_trace ?? true;
  const interlock = new SafetyInterlock();
  const dt = c.dt_s;

  let detectDelayS: number;
  let gateReason: string;
  let staleStopEvent: number;
  let marginCheck: PreemptMarginResult;

  if (profile.async_preempt) {
    const frameAge =
      opts?.spotter_frame_age_override_s === undefined || opts?.spotter_frame_age_override_s === null
        ? profile.spotter_frame_age_s
        : requireFiniteNumber(opts.spotter_frame_age_override_s, 'spotter_frame_age_override_s', {
            minValue: 0.0,
          });
    const spotLat =
      opts?.spotter_latency_override_s === undefined || opts?.spotter_latency_override_s === null
        ? profile.tau_spot_s
        : requireFiniteNumber(opts.spotter_latency_override_s, 'spotter_latency_override_s', {
            minValue: 0.0,
          });
    const tStamp: number | null = opts?.spotter_stamp_missing ? null : c.hazard_trigger_s - frameAge;
    const gate = checkSpotterGate({
      t_mono: c.hazard_trigger_s,
      t_frame_stamp: tStamp,
      spotter_latency_s: spotLat,
      max_frame_age_s: profile.max_frame_age_s,
      max_spotter_latency_s: profile.max_spotter_latency_s,
    });
    if (!gate.ok) {
      detectDelayS = profile.tau_preempt_s + profile.tau_act_s;
      gateReason = gate.reason;
      staleStopEvent = 1;
    } else {
      detectDelayS = frameAge + spotLat + profile.tau_preempt_s + profile.tau_act_s;
      gateReason = 'QUICK_SPOTTER_PREEMPT';
      staleStopEvent = 0;
    }
    marginCheck = checkPreemptMargin({
      v_rel_mps: c.v_cruise_mps,
      frame_age_s: frameAge,
      tau_spot_s: spotLat,
      tau_preempt_s: profile.tau_preempt_s,
      tau_act_s: profile.tau_act_s,
      a_brake_mps2: c.a_brake_mps2,
      tau_react_max_s: 0.15,
      r_margin_m: Math.max(0.0, c.hazard_x_m - c.v_cruise_mps * c.hazard_trigger_s),
    });
  } else {
    // Coupled path: slow-planner wait + jitter directly becomes reaction latency.
    // Honest invariant: NEVER pass 0 here — pass real agent_wait_s + jitter_s and tau_act_s.
    detectDelayS = profile.agent_wait_s + jit + profile.tau_act_s;
    gateReason = 'SYNC_PLANNER_STOP';
    staleStopEvent = 0;
    marginCheck = checkPreemptMargin({
      v_rel_mps: c.v_cruise_mps,
      frame_age_s: 0.0,
      tau_spot_s: 0.0,
      tau_preempt_s: profile.agent_wait_s + jit,
      tau_act_s: profile.tau_act_s,
      a_brake_mps2: c.a_brake_mps2,
      tau_react_max_s: 0.15,
      r_margin_m: Math.max(0.0, c.hazard_x_m - c.v_cruise_mps * c.hazard_trigger_s),
    });
  }

  const closedForm = computeStoppingDistance(c.v_cruise_mps, detectDelayS, c.a_brake_mps2);
  const cruiseTicks = _quantizeTicks(c.hazard_trigger_s, dt);
  const coastTicks = _quantizeTicks(detectDelayS, dt);

  let xEe = 0.0;
  let vEe = c.v_cruise_mps;
  let simT = 0.0;
  let tick = 0;
  const trace: TraceRecord[] = [];
  let verdict: Verdict = interlock.verdict();

  const log = (phase: TracePhase, reason: string): void => {
    if (recordTrace) {
      trace.push({
        experiment: experimentName,
        profile: profile.name,
        tick,
        sim_time_s: round6(simT),
        wall_time_s: round6(simT),
        gamma: 1.0,
        phase,
        x_ee_m: round6(xEe),
        v_ee_mps: round6(vEe),
        x_ref_m: round6(c.hazard_x_m),
        idle_sim_drift_s: 0.0,
        gate_reason: reason,
        verdict,
      });
    }
  };

  for (let i = 0; i < cruiseTicks; i++) {
    xEe += vEe * dt;
    simT += dt;
    tick += 1;
    log('cruise', 'OK');
  }

  const xAtHazard = xEe;

  for (let i = 0; i < coastTicks; i++) {
    xEe += vEe * dt;
    simT += dt;
    tick += 1;
    log('reaction_coast', gateReason);
  }

  const xBrakeStart = xEe;
  verdict = interlock.bypassStop(gateReason, {
    side_effect_class: sideEffectClass,
    latch_estop: false,
  });

  while (vEe > 0.0) {
    const [nextX, nextV] = _advanceBrakingStep(xEe, vEe, c.a_brake_mps2, dt);
    xEe = nextX;
    vEe = nextV;
    simT += dt;
    tick += 1;
    log('braking', gateReason);
  }

  const xStop = xEe;
  const simReactionDistM = xBrakeStart - xAtHazard;
  const simBrakingDistM = xStop - xBrakeStart;
  const simStoppingDistM = xStop - xAtHazard;
  const overshootM = Math.max(0.0, xStop - c.hazard_x_m);
  const hazardViolated = xStop > c.hazard_x_m;

  const summary = roundMetricsDeep<HazardStopSummary>({
    profile: profile.name,
    experiment: experimentName,
    planner_jitter_s: jit,
    reaction_latency_s: detectDelayS,
    reaction_distance_m: simReactionDistM,
    braking_distance_m: simBrakingDistM,
    stopping_distance_m: simStoppingDistM,
    closed_form_stopping_distance_m: closedForm.stopping_distance_m,
    closed_form_braking_distance_m: closedForm.braking_distance_m,
    x_at_hazard_m: xAtHazard,
    x_stop_m: xStop,
    hazard_x_m: c.hazard_x_m,
    overshoot_m: overshootM,
    hazard_violated: hazardViolated,
    stale_stop_events: staleStopEvent,
    gate_reason: gateReason,
    verdict,
    bypass_stop_count: interlock.bypass_stop_count,
    preempt_margin_all_ok: marginCheck.all_ok,
  });

  return {summary, marginCheck: roundMetricsDeep(marginCheck), trace};
}

export interface StaleFaultCaseResult {
  readonly case: 'stale_frame' | 'missing_stamp' | 'future_stamp' | 'spotter_timeout';
  readonly gate_ok: boolean;
  readonly gate_reason: GateReason;
  readonly gate_action: 'CONTINUE' | 'SAFE_STOP';
  readonly frame_age_s: number | null;
  readonly verdict: Verdict;
  readonly write_blocked_after_fault: boolean;
  readonly read_only_allowed_after_fault: boolean;
  readonly bypass_stop_count: number;
}

export interface StaleObservationSuiteSummary {
  readonly profile: ProfileName;
  readonly max_frame_age_s: number;
  readonly max_spotter_latency_s: number;
  readonly stale_stop_events: number;
  readonly all_faults_failed_closed: boolean;
  readonly cases: readonly StaleFaultCaseResult[];
  readonly closed_loop_stale: HazardStopSummary;
  readonly strict_ack_rejections: {
    readonly int_1: boolean;
    readonly str_true: boolean;
    readonly str_false: boolean;
    readonly none: boolean;
    readonly false: boolean;
  };
  readonly good_reset_accepted: boolean;
  readonly replay_keeps_new_estop_latched: boolean;
}

export function simulateStaleObservationSuite(
  asyncProfile: SchedulerProfile,
  cfg?: SandboxConfig,
  opts?: {readonly injected_frame_age_s?: number},
): {
  readonly summary: StaleObservationSuiteSummary;
  readonly closedLoopMarginCheck: PreemptMarginResult;
  readonly trace: TraceRecord[];
} {
  const c = cfg ?? DEFAULT_SANDBOX_CONFIG;
  const injectedAge = opts?.injected_frame_age_s ?? 0.3;
  const cases: StaleFaultCaseResult[] = [];
  const allTrace: TraceRecord[] = [];

  const faultSpecs: ReadonlyArray<
    readonly [StaleFaultCaseResult['case'], number, number | null, number]
  > = [
    ['stale_frame', 1.0, 0.7, 0.03],
    ['missing_stamp', 1.0, null, 0.03],
    ['future_stamp', 1.0, 1.1, 0.03],
    ['spotter_timeout', 1.0, 0.98, 0.22],
  ];

  let staleStopTotal = 0;
  for (const [caseName, tMono, tStamp, spotLat] of faultSpecs) {
    const gate = checkSpotterGate({
      t_mono: tMono,
      t_frame_stamp: tStamp,
      spotter_latency_s: spotLat,
      max_frame_age_s: asyncProfile.max_frame_age_s,
      max_spotter_latency_s: asyncProfile.max_spotter_latency_s,
    });
    const interlock = new SafetyInterlock();
    let verdict: Verdict;
    let blockedWrite: boolean;
    let allowedRead: boolean;
    if (!gate.ok) {
      staleStopTotal += 1;
      verdict = interlock.bypassStop(gate.reason, {
        side_effect_class:
          caseName === 'stale_frame' ? SIDE_EFFECT_IRREVERSIBLE : SIDE_EFFECT_REVERSIBLE,
        latch_estop: false,
      });
      blockedWrite = !interlock.allowAction(SIDE_EFFECT_REVERSIBLE);
      allowedRead = interlock.allowAction(SIDE_EFFECT_READ_ONLY);
    } else {
      verdict = interlock.verdict();
      blockedWrite = false;
      allowedRead = true;
    }

    cases.push(
      roundMetricsDeep<StaleFaultCaseResult>({
        case: caseName,
        gate_ok: gate.ok,
        gate_reason: gate.reason,
        gate_action: gate.action,
        frame_age_s: gate.frame_age_s,
        verdict,
        write_blocked_after_fault: blockedWrite,
        read_only_allowed_after_fault: allowedRead,
        bypass_stop_count: interlock.bypass_stop_count,
      }),
    );

    allTrace.push({
      experiment: 'stale_observation',
      profile: asyncProfile.name,
      tick: allTrace.length + 1,
      sim_time_s: round6(tMono),
      wall_time_s: round6(tMono),
      gamma: 1.0,
      phase: caseName,
      x_ee_m: round6(c.v_cruise_mps * c.hazard_trigger_s),
      v_ee_mps: round6(!gate.ok ? 0.0 : c.v_cruise_mps),
      x_ref_m: round6(c.hazard_x_m),
      idle_sim_drift_s: 0.0,
      gate_reason: gate.reason,
      verdict,
    });
  }

  const closedLoop = simulateHazardStop(asyncProfile, c, {
    experiment_name: 'stale_observation_closed_loop',
    spotter_frame_age_override_s: injectedAge,
    side_effect_class: SIDE_EFFECT_IRREVERSIBLE,
    record_trace: true,
  });
  allTrace.push(...closedLoop.trace);

  const guard = new SafetyInterlock();
  guard.bypassStop('fault_1', {side_effect_class: SIDE_EFFECT_REVERSIBLE, latch_estop: true});
  const badAcks = {
    int_1: guard.resetEstop({idempotency_key: 'bad-1', operator_ack: 1}).accepted,
    str_true: guard.resetEstop({idempotency_key: 'bad-2', operator_ack: 'true'}).accepted,
    str_false: guard.resetEstop({idempotency_key: 'bad-3', operator_ack: 'false'}).accepted,
    none: guard.resetEstop({idempotency_key: 'bad-4', operator_ack: null}).accepted,
    false: guard.resetEstop({idempotency_key: 'bad-5', operator_ack: false}).accepted,
  };
  const goodReset = guard.resetEstop({idempotency_key: 'ok-1', operator_ack: true});
  guard.bypassStop('fault_2_after_reset', {
    side_effect_class: SIDE_EFFECT_REVERSIBLE,
    latch_estop: true,
  });
  const replayedReset = guard.resetEstop({idempotency_key: 'ok-1', operator_ack: true});

  const summary = roundMetricsDeep<StaleObservationSuiteSummary>({
    profile: asyncProfile.name,
    max_frame_age_s: asyncProfile.max_frame_age_s,
    max_spotter_latency_s: asyncProfile.max_spotter_latency_s,
    stale_stop_events: staleStopTotal + closedLoop.summary.stale_stop_events,
    all_faults_failed_closed: cases.every(
      item => !item.gate_ok && item.gate_action === 'SAFE_STOP',
    ),
    cases,
    closed_loop_stale: closedLoop.summary,
    strict_ack_rejections: badAcks,
    good_reset_accepted: goodReset.accepted,
    replay_keeps_new_estop_latched: replayedReset.replayed && guard.estop_latched,
  });

  return {summary, closedLoopMarginCheck: closedLoop.marginCheck, trace: allTrace};
}

// ============================================================================
// Top-level experiment runners (exact mirror of run_sandbox.py)
// ============================================================================

export function runSerialVsAsync(cfg?: SandboxConfig) {
  const c = cfg ?? DEFAULT_SANDBOX_CONFIG;
  const profiles = defaultProfiles();
  const runs: MovingTargetSummary[] = [];
  const trace: TraceRecord[] = [];
  for (const [modeName, gamma] of RUABENCH_TIMING_MODES) {
    for (const pname of PROFILE_ORDER) {
      const {summary, trace: tRows} = simulateMovingTarget(profiles[pname], gamma, c, {
        experiment_name: `serial_vs_async:${modeName}`,
        record_trace: true,
      });
      runs.push({...summary, timing_mode: modeName});
      trace.push(...tRows);
    }
  }
  return {data: {experiment: 'serial_vs_async' as const, runs}, trace};
}

export function runSuddenHazardStop(cfg?: SandboxConfig) {
  const c = cfg ?? DEFAULT_SANDBOX_CONFIG;
  const profiles = defaultProfiles();
  const runs: HazardStopSummary[] = [];
  const trace: TraceRecord[] = [];
  for (const pname of PROFILE_ORDER) {
    const {summary, trace: tRows} = simulateHazardStop(profiles[pname], c, {
      planner_jitter_s: 0.0,
      experiment_name: 'sudden_hazard_stop',
      record_trace: true,
    });
    runs.push(summary);
    trace.push(...tRows);
  }
  return {data: {experiment: 'sudden_hazard_stop' as const, runs}, trace};
}

export function runJitterSpike(cfg?: SandboxConfig, jitterS = DEFAULT_JITTER_SPIKE_S) {
  const c = cfg ?? DEFAULT_SANDBOX_CONFIG;
  const profiles = defaultProfiles();
  const runs: HazardStopSummary[] = [];
  const trace: TraceRecord[] = [];
  for (const pname of PROFILE_ORDER) {
    const {summary, trace: tRows} = simulateHazardStop(profiles[pname], c, {
      planner_jitter_s: jitterS,
      experiment_name: 'jitter_spike',
      record_trace: true,
    });
    runs.push(summary);
    trace.push(...tRows);
  }
  return {data: {experiment: 'jitter_spike' as const, planner_jitter_s: jitterS, runs}, trace};
}

export function runStaleObservation(cfg?: SandboxConfig) {
  const c = cfg ?? DEFAULT_SANDBOX_CONFIG;
  const asyncProf = defaultProfiles().flash_async_decoupled;
  const {summary, trace} = simulateStaleObservationSuite(asyncProf, c);
  return {data: {experiment: 'stale_observation' as const, ...summary}, trace};
}

export interface ExperimentsPayload {
  readonly dt_s: number;
  readonly v_cruise_mps: number;
  readonly a_brake_mps2: number;
  readonly hazard_x_m: number;
  readonly disclaimer: string;
  readonly experiments: {
    readonly serial_vs_async?: ReturnType<typeof runSerialVsAsync>['data'];
    readonly sudden_hazard_stop?: ReturnType<typeof runSuddenHazardStop>['data'];
    readonly jitter_spike?: ReturnType<typeof runJitterSpike>['data'];
    readonly stale_observation?: ReturnType<typeof runStaleObservation>['data'];
  };
}

export function runExperiments(experiment: PresetId | 'all' = 'all'): {
  readonly payload: ExperimentsPayload;
  readonly trace: TraceRecord[];
} {
  const cfg = DEFAULT_SANDBOX_CONFIG;
  const selected: readonly PresetId[] = experiment === 'all' ? EXPERIMENT_NAMES : [experiment];
  const results: Record<string, unknown> = {};
  const allTrace: TraceRecord[] = [];

  for (const name of selected) {
    if (name === 'serial_vs_async') {
      const r = runSerialVsAsync(cfg);
      results[name] = r.data;
      allTrace.push(...r.trace);
    } else if (name === 'sudden_hazard_stop') {
      const r = runSuddenHazardStop(cfg);
      results[name] = r.data;
      allTrace.push(...r.trace);
    } else if (name === 'jitter_spike') {
      const r = runJitterSpike(cfg);
      results[name] = r.data;
      allTrace.push(...r.trace);
    } else if (name === 'stale_observation') {
      const r = runStaleObservation(cfg);
      results[name] = r.data;
      allTrace.push(...r.trace);
    }
  }

  const payload: ExperimentsPayload = {
    dt_s: cfg.dt_s,
    v_cruise_mps: cfg.v_cruise_mps,
    a_brake_mps2: cfg.a_brake_mps2,
    hazard_x_m: cfg.hazard_x_m,
    disclaimer: TEACHING_DISCLAIMER,
    experiments: results as ExperimentsPayload['experiments'],
  };

  return {payload, trace: allTrace};
}

// ============================================================================
// Interactive playground parameter model & UI snapshot helpers
// ============================================================================

export interface PlaygroundParams {
  readonly preset: PresetId;
  readonly gamma: number;
  readonly inferenceScale: number;
  readonly plannerJitterS: number;
  readonly maxFrameAgeS: number;
  readonly injectedFrameAgeS: number;
}

export function createPresetParams(preset: PresetId): PlaygroundParams {
  switch (preset) {
    case 'serial_vs_async':
      return {
        preset,
        gamma: 1.0,
        inferenceScale: 1.0,
        plannerJitterS: 0.0,
        maxFrameAgeS: 0.25,
        injectedFrameAgeS: 0.02,
      };
    case 'sudden_hazard_stop':
      return {
        preset,
        gamma: 1.0,
        inferenceScale: 1.0,
        plannerJitterS: 0.0,
        maxFrameAgeS: 0.25,
        injectedFrameAgeS: 0.02,
      };
    case 'jitter_spike':
      return {
        preset,
        gamma: 1.0,
        inferenceScale: 1.0,
        plannerJitterS: DEFAULT_JITTER_SPIKE_S,
        maxFrameAgeS: 0.25,
        injectedFrameAgeS: 0.02,
      };
    case 'stale_observation':
      return {
        preset,
        gamma: 1.0,
        inferenceScale: 1.0,
        plannerJitterS: 0.0,
        maxFrameAgeS: 0.25,
        injectedFrameAgeS: 0.3,
      };
  }
}

export interface TimelineSegment {
  readonly t0: number;
  readonly t1: number;
  readonly phase: TracePhase;
  readonly gate_reason: string;
  readonly verdict: Verdict;
}

export interface TimelineKeyNode {
  readonly id: string;
  readonly profile: ProfileName;
  readonly tS: number;
  readonly kind: 'hazard_trigger' | 'spotter_preempt' | 'brake_start' | 'standstill' | 'intercept' | 'escaped';
  readonly xEeM: number;
  readonly vEeMps: number;
  readonly xRefM: number;
  readonly phase: TracePhase;
  readonly gateReason: string;
  readonly verdict: Verdict;
}

export interface InstantSample {
  readonly profile: ProfileName;
  readonly sim_time_s: number;
  readonly wall_time_s: number;
  readonly phase: TracePhase;
  readonly x_ee_m: number;
  readonly v_ee_mps: number;
  readonly x_ref_m: number;
  readonly idle_sim_drift_s: number;
  readonly gate_reason: string;
  readonly verdict: Verdict;
  readonly finished: boolean;
}

export interface GammaModeRow {
  readonly mode: TimingModeName;
  readonly gamma: number;
  readonly runs: Record<ProfileName, MovingTargetSummary>;
}

export interface PlaygroundSnapshot {
  readonly cfg: SandboxConfig;
  readonly params: PlaygroundParams;
  readonly profiles: Record<ProfileName, SchedulerProfile>;
  readonly isMovingMode: boolean;
  readonly movingByProfile: Record<
    ProfileName,
    {readonly summary: MovingTargetSummary; readonly trace: readonly TraceRecord[]}
  >;
  readonly hazardByProfile: Record<
    ProfileName,
    {
      readonly summary: HazardStopSummary;
      readonly marginCheck: PreemptMarginResult;
      readonly trace: readonly TraceRecord[];
    }
  >;
  readonly gammaSweep: readonly GammaModeRow[];
  readonly staleSuite: StaleObservationSuiteSummary;
  readonly timelineSegments: Record<ProfileName, readonly TimelineSegment[]>;
  readonly keyNodes: readonly TimelineKeyNode[];
  readonly tEndS: number;
  readonly xMaxM: number;
  readonly frameAgeDeltaS: number;
  readonly frameAgeStale: boolean;
}

function buildSegmentsFromTrace(trace: readonly TraceRecord[]): TimelineSegment[] {
  const segments: TimelineSegment[] = [];
  let prevWall = 0.0;
  for (const row of trace) {
    const t0 = prevWall;
    const t1 = Math.max(t0, row.wall_time_s);
    const last = segments[segments.length - 1];
    if (last && last.phase === row.phase && Math.abs(last.t1 - t0) <= 1e-6) {
      segments[segments.length - 1] = {
        ...last,
        t1,
        gate_reason: row.gate_reason,
        verdict: row.verdict,
      };
    } else if (t1 > t0 + 1e-9) {
      segments.push({
        t0,
        t1,
        phase: row.phase,
        gate_reason: row.gate_reason,
        verdict: row.verdict,
      });
    }
    prevWall = t1;
  }
  return segments;
}

export function sampleTraceAtWallTime(
  trace: readonly TraceRecord[],
  wallT: number,
  profile: ProfileName,
  isMovingMode: boolean,
  cfg: SandboxConfig,
): InstantSample {
  if (trace.length === 0) {
    return {
      profile,
      sim_time_s: 0,
      wall_time_s: 0,
      phase: isMovingMode ? 'agent_wait_idle' : 'cruise',
      x_ee_m: 0,
      v_ee_mps: isMovingMode ? 0 : cfg.v_cruise_mps,
      x_ref_m: isMovingMode ? cfg.target_start_m : cfg.hazard_x_m,
      idle_sim_drift_s: 0,
      gate_reason: 'OK',
      verdict: VERDICT_RUNNING,
      finished: false,
    };
  }
  if (wallT <= 0) {
    const first = trace[0];
    return {
      profile,
      sim_time_s: 0,
      wall_time_s: 0,
      phase: first.phase,
      x_ee_m: 0,
      v_ee_mps: isMovingMode ? 0 : cfg.v_cruise_mps,
      x_ref_m: isMovingMode ? cfg.target_start_m : cfg.hazard_x_m,
      idle_sim_drift_s: 0,
      gate_reason: 'OK',
      verdict: VERDICT_RUNNING,
      finished: false,
    };
  }
  const last = trace[trace.length - 1];
  if (wallT >= last.wall_time_s) {
    return {
      profile,
      sim_time_s: last.sim_time_s,
      wall_time_s: last.wall_time_s,
      phase: last.phase,
      x_ee_m: last.x_ee_m,
      v_ee_mps: last.v_ee_mps,
      x_ref_m: last.x_ref_m,
      idle_sim_drift_s: last.idle_sim_drift_s,
      gate_reason: last.gate_reason,
      verdict: last.verdict,
      finished: true,
    };
  }

  // Binary search for first trace row with wall_time_s >= wallT.
  let lo = 0;
  let hi = trace.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (trace[mid].wall_time_s < wallT) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  const curr = trace[lo];
  const prev = lo > 0 ? trace[lo - 1] : null;
  const t0 = prev ? prev.wall_time_s : 0.0;
  const t1 = curr.wall_time_s;
  const alpha = t1 > t0 + 1e-9 ? Math.max(0, Math.min(1, (wallT - t0) / (t1 - t0))) : 1.0;

  const prevSimT = prev ? prev.sim_time_s : 0.0;
  const prevXee = prev ? prev.x_ee_m : 0.0;
  const prevXref = prev ? prev.x_ref_m : isMovingMode ? cfg.target_start_m : cfg.hazard_x_m;
  const prevDrift = prev ? prev.idle_sim_drift_s : 0.0;
  const prevVee = prev ? prev.v_ee_mps : isMovingMode ? 0.0 : cfg.v_cruise_mps;

  // During wait/dispatch phases, EE stays stationary while target drifts linearly across the wait window.
  const isWaitPhase = curr.phase === 'agent_wait_idle' || curr.phase === 'primitive_dispatch';
  const xEeInterp = isWaitPhase ? prevXee : prevXee + (curr.x_ee_m - prevXee) * alpha;
  const vEeInterp = isWaitPhase ? 0.0 : prevVee + (curr.v_ee_mps - prevVee) * alpha;

  return {
    profile,
    sim_time_s: round6(prevSimT + (curr.sim_time_s - prevSimT) * alpha),
    wall_time_s: round6(wallT),
    phase: curr.phase,
    x_ee_m: round6(xEeInterp),
    v_ee_mps: round6(vEeInterp),
    x_ref_m: round6(prevXref + (curr.x_ref_m - prevXref) * alpha),
    idle_sim_drift_s: round6(prevDrift + (curr.idle_sim_drift_s - prevDrift) * alpha),
    gate_reason: curr.gate_reason,
    verdict: curr.verdict,
    finished: false,
  };
}

export function evaluatePlaygroundSnapshot(params: PlaygroundParams): PlaygroundSnapshot {
  const cfg = DEFAULT_SANDBOX_CONFIG;
  const baseProfiles = defaultProfiles();
  const profiles: Record<ProfileName, SchedulerProfile> = {
    serial_blocking: buildScaledProfile(baseProfiles.serial_blocking, {
      inferenceScale: params.inferenceScale,
      maxFrameAgeS: params.maxFrameAgeS,
    }),
    offloaded_serial: buildScaledProfile(baseProfiles.offloaded_serial, {
      inferenceScale: params.inferenceScale,
      maxFrameAgeS: params.maxFrameAgeS,
    }),
    flash_async_decoupled: buildScaledProfile(baseProfiles.flash_async_decoupled, {
      inferenceScale: params.inferenceScale,
      maxFrameAgeS: params.maxFrameAgeS,
    }),
  };

  const isMovingMode = params.preset === 'serial_vs_async';

  const movingByProfile = {
    serial_blocking: simulateMovingTarget(profiles.serial_blocking, params.gamma, cfg, {
      planner_jitter_s: params.plannerJitterS,
      experiment_name: 'serial_vs_async',
      record_trace: isMovingMode,
    }),
    offloaded_serial: simulateMovingTarget(profiles.offloaded_serial, params.gamma, cfg, {
      planner_jitter_s: params.plannerJitterS,
      experiment_name: 'serial_vs_async',
      record_trace: isMovingMode,
    }),
    flash_async_decoupled: simulateMovingTarget(profiles.flash_async_decoupled, params.gamma, cfg, {
      planner_jitter_s: params.plannerJitterS,
      experiment_name: 'serial_vs_async',
      record_trace: isMovingMode,
    }),
  };

  const hazardSideEffect: SideEffectClass =
    params.preset === 'stale_observation' ? SIDE_EFFECT_IRREVERSIBLE : SIDE_EFFECT_REVERSIBLE;

  const hazardByProfile = {
    serial_blocking: simulateHazardStop(profiles.serial_blocking, cfg, {
      planner_jitter_s: params.plannerJitterS,
      experiment_name: params.preset,
      record_trace: !isMovingMode,
    }),
    offloaded_serial: simulateHazardStop(profiles.offloaded_serial, cfg, {
      planner_jitter_s: params.plannerJitterS,
      experiment_name: params.preset,
      record_trace: !isMovingMode,
    }),
    flash_async_decoupled: simulateHazardStop(profiles.flash_async_decoupled, cfg, {
      planner_jitter_s: params.plannerJitterS,
      experiment_name:
        params.preset === 'stale_observation' ? 'stale_observation_closed_loop' : params.preset,
      spotter_frame_age_override_s: params.injectedFrameAgeS,
      side_effect_class: hazardSideEffect,
      record_trace: !isMovingMode,
    }),
  };

  const gammaSweep: GammaModeRow[] = RUABENCH_TIMING_MODES.map(([mode, g]) => ({
    mode,
    gamma: g,
    runs: {
      serial_blocking: simulateMovingTarget(profiles.serial_blocking, g, cfg, {
        planner_jitter_s: params.plannerJitterS,
        record_trace: false,
      }).summary,
      offloaded_serial: simulateMovingTarget(profiles.offloaded_serial, g, cfg, {
        planner_jitter_s: params.plannerJitterS,
        record_trace: false,
      }).summary,
      flash_async_decoupled: simulateMovingTarget(profiles.flash_async_decoupled, g, cfg, {
        planner_jitter_s: params.plannerJitterS,
        record_trace: false,
      }).summary,
    },
  }));

  const staleSuite = simulateStaleObservationSuite(profiles.flash_async_decoupled, cfg, {
    injected_frame_age_s: params.injectedFrameAgeS,
  }).summary;

  const timelineSegments: Record<ProfileName, readonly TimelineSegment[]> = {
    serial_blocking: buildSegmentsFromTrace(
      isMovingMode ? movingByProfile.serial_blocking.trace : hazardByProfile.serial_blocking.trace,
    ),
    offloaded_serial: buildSegmentsFromTrace(
      isMovingMode
        ? movingByProfile.offloaded_serial.trace
        : hazardByProfile.offloaded_serial.trace,
    ),
    flash_async_decoupled: buildSegmentsFromTrace(
      isMovingMode
        ? movingByProfile.flash_async_decoupled.trace
        : hazardByProfile.flash_async_decoupled.trace,
    ),
  };

  const keyNodes: TimelineKeyNode[] = [];
  let tEndS = 1.0;
  let xMaxM = isMovingMode ? 0.92 : 0.95;

  for (const pname of PROFILE_ORDER) {
    const segs = timelineSegments[pname];
    if (segs.length > 0) {
      tEndS = Math.max(tEndS, segs[segs.length - 1].t1);
    }
    if (isMovingMode) {
      const m = movingByProfile[pname];
      xMaxM = Math.max(xMaxM, m.summary.final_ee_m + 0.08, m.summary.final_target_m + 0.08, cfg.target_exit_m + 0.08);
      const lastRow = m.trace[m.trace.length - 1];
      if (lastRow) {
        keyNodes.push({
          id: `${pname}-end`,
          profile: pname,
          tS: lastRow.wall_time_s,
          kind: m.summary.intercepted ? 'intercept' : 'escaped',
          xEeM: lastRow.x_ee_m,
          vEeMps: lastRow.v_ee_mps,
          xRefM: lastRow.x_ref_m,
          phase: lastRow.phase,
          gateReason: lastRow.gate_reason,
          verdict: lastRow.verdict,
        });
      }
    } else {
      const h = hazardByProfile[pname];
      xMaxM = Math.max(xMaxM, h.summary.x_stop_m + 0.12, cfg.hazard_x_m + 0.2);
      const brakeRow = h.trace.find(r => r.phase === 'braking');
      if (brakeRow) {
        const prevIdx = Math.max(0, h.trace.indexOf(brakeRow) - 1);
        const startRow = h.trace[prevIdx];
        keyNodes.push({
          id: `${pname}-brake`,
          profile: pname,
          tS: startRow.wall_time_s,
          kind: pname === 'flash_async_decoupled' ? 'spotter_preempt' : 'brake_start',
          xEeM: startRow.x_ee_m,
          vEeMps: startRow.v_ee_mps,
          xRefM: startRow.x_ref_m,
          phase: 'braking',
          gateReason: h.summary.gate_reason,
          verdict: h.summary.verdict,
        });
      }
      const lastRow = h.trace[h.trace.length - 1];
      if (lastRow) {
        keyNodes.push({
          id: `${pname}-stop`,
          profile: pname,
          tS: lastRow.wall_time_s,
          kind: 'standstill',
          xEeM: lastRow.x_ee_m,
          vEeMps: 0.0,
          xRefM: lastRow.x_ref_m,
          phase: lastRow.phase,
          gateReason: h.summary.gate_reason,
          verdict: h.summary.verdict,
        });
      }
    }
  }

  const frameAgeDeltaS = round6(params.injectedFrameAgeS - params.maxFrameAgeS);
  const frameAgeStale = params.injectedFrameAgeS > params.maxFrameAgeS;

  return {
    cfg,
    params,
    profiles,
    isMovingMode,
    movingByProfile,
    hazardByProfile,
    gammaSweep,
    staleSuite,
    timelineSegments,
    keyNodes,
    tEndS: round6(tEndS),
    xMaxM: round6(xMaxM),
    frameAgeDeltaS,
    frameAgeStale,
  };
}

let cachedDefaultReference: ExperimentsPayload | null = null;

export function getDefaultSandboxReference(): ExperimentsPayload {
  if (!cachedDefaultReference) {
    cachedDefaultReference = runExperiments('all').payload;
  }
  return cachedDefaultReference;
}
