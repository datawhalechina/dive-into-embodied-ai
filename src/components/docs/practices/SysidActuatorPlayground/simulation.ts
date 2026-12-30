/**
 * Pure TypeScript 1:1 mirror of codes/practices/quadruped/sysid-actuator-sandbox/
 * {actuator_model.py, sysid.py}. Zero external dependencies.
 *
 * Output-shaft dynamics:
 *   J * ddq + b * dq + tau_c * tanh(dq / v0) = tau_eff
 *   tau_eff[k] = clip(tau_cmd[k - d_ticks], -tau_max, tau_max)
 *
 * All default preset values are idealized synthetic parameters for pedagogy,
 * not bench-measured hardware data.
 */

export type ExperimentName =
  | 'nominal_id'
  | 'delay_mismatch'
  | 'friction_saturation'
  | 'excitation_poor';

export const EXPERIMENT_NAMES: readonly ExperimentName[] = [
  'nominal_id',
  'delay_mismatch',
  'friction_saturation',
  'excitation_poor',
] as const;

export const KAPPA_WARN_THRESHOLD = 30.0;
export const DEFAULT_FRICTION_VEL_SCALE = 0.08;
export const DEFAULT_DT = 0.005;
export const DEFAULT_SUBSTEPS = 8;
export const DEFAULT_D_MAX = 6;
export const DEFAULT_N_ID_STEPS = 1000;
export const DEFAULT_N_EVAL_STEPS = 800;
export const DEFAULT_SAT_TOL = 1e-6;

export type ExcitationKind = 'rich' | 'poor';

export type SysIdErrorCode =
  | 'INSUFFICIENT_UNSATURATED_SAMPLES'
  | 'DEGENERATE_REGRESSOR'
  | 'SINGULAR_SYSTEM'
  | 'INVALID_CONFIG';

export type SysIdWarningCode =
  | 'HIGH_CONDITION_NUMBER'
  | 'UNPHYSICAL_RAW_ESTIMATE'
  | 'SATURATION_DETECTED';

export interface ActuatorParams {
  readonly inertia: number; // J [kg*m^2], > 0
  readonly viscousDamping: number; // b [N*m*s/rad], >= 0
  readonly coulombFriction: number; // tau_c [N*m], >= 0
  readonly frictionVelScale: number; // v0 [rad/s], > 0
  readonly tauMax: number; // torque saturation limit [N*m], > 0
  readonly delayTicks: number; // discrete pure input delay d_ticks >= 0
}

export interface SensorNoiseConfig {
  readonly qStd: number;
  readonly dqStd: number;
  readonly tauStd: number;
}

export interface SimulationTrace {
  readonly dt: number;
  readonly substeps: number;
  readonly t: Float64Array;
  readonly qRef: Float64Array;
  readonly dqRef: Float64Array;
  readonly ddqRef: Float64Array;
  readonly qTrue: Float64Array;
  readonly dqTrue: Float64Array;
  readonly qMeas: Float64Array;
  readonly dqMeas: Float64Array;
  readonly tauCmd: Float64Array;
  readonly tauDelayed: Float64Array;
  readonly tauEff: Float64Array;
  readonly tauMeas: Float64Array;
  readonly saturated: Uint8Array;
}

export type ReferenceFn = (t: number) => readonly [number, number, number];

export interface SysIdFit {
  readonly delayTicks: number;
  readonly inertiaHat: number;
  readonly dampingHat: number;
  readonly coulombHat: number;
  readonly rawPhysicallyValid: boolean;
  readonly nWindowTicks: number;
  readonly nSamplesUsed: number;
  readonly nExcludedSaturated: number;
  readonly residualEnergy: number;
  readonly residualMse: number;
  readonly residualRmse: number;
  readonly conditionNumber: number;
  readonly gramEigenvalues: readonly [number, number, number];
  readonly colNorms: readonly [number, number, number];
  readonly ridgeLambda: number;
  readonly excludeSaturated: boolean;
}

export interface HoldoutEval {
  readonly windowStart: number;
  readonly windowEnd: number;
  readonly residualEnergyBefore: number;
  readonly residualEnergyAfter: number;
  readonly residualRmseBefore: number;
  readonly residualRmseAfter: number;
  readonly energyReductionPct: number;
  readonly trackingQRmseBefore: number;
  readonly trackingQRmseAfter: number;
  readonly trackingDqRmseBefore: number;
  readonly trackingDqRmseAfter: number;
  readonly trackingRmseReductionPct: number;
}

export interface ExperimentConfig {
  readonly name: ExperimentName;
  readonly trueParams: ActuatorParams;
  readonly initialGuess: readonly [number, number, number, number]; // (J0, b0, tau_c0, d0)
  readonly dt: number;
  readonly substeps: number;
  readonly nIdSteps: number;
  readonly nEvalSteps: number;
  readonly dMax: number;
  readonly ridgeLambda: number;
  readonly kappaWarnThreshold: number;
  readonly idKp: number;
  readonly idKd: number;
  readonly evalKp: number;
  readonly evalKd: number;
  readonly noise: SensorNoiseConfig;
  readonly idSeed: number;
  readonly evalSeed: number;
  readonly excludeSaturated: boolean;
  readonly excitationKind: ExcitationKind;
  readonly excitationScale: number;
  readonly poorWobbleAmp: number;
  readonly satTol: number;
}

export interface ParamRelErrors {
  readonly inertia: number;
  readonly viscousDamping: number;
  readonly coulombFriction: number;
}

export interface ExperimentResult {
  readonly config: ExperimentConfig;
  readonly selectedFit: SysIdFit;
  readonly delaySweep: readonly SysIdFit[];
  readonly baselineFit: SysIdFit | null;
  readonly baselineLabel: 'naive_fixed_d0' | 'unmasked_saturated' | null;
  readonly holdout: HoldoutEval;
  readonly idSaturatedCount: number;
  readonly idSaturationRatio: number;
  readonly paramRelErrors: ParamRelErrors;
  readonly calibrated: boolean;
  readonly warningCodes: readonly SysIdWarningCode[];
}

export interface PlaygroundParams {
  readonly preset: ExperimentName;
  readonly delayTicks: number;
  readonly coulombFriction: number;
  readonly ridgeLambdaExp: number; // log10(lambda), e.g. -6 => 1e-6
  readonly excitationAmp: number; // rich: excitationScale; poor: wobble_amp [rad]
  readonly excludeSaturated: boolean;
}

export interface WaveformPoint {
  readonly t: number;
  readonly qRef: number;
  readonly qBefore: number;
  readonly qAfter: number;
}

export interface WaveformBundle {
  readonly points: readonly WaveformPoint[];
  readonly qRmseBefore: number;
  readonly qRmseAfter: number;
  readonly dqRmseBefore: number;
  readonly dqRmseAfter: number;
  readonly qReductionPct: number;
  readonly durationS: number;
  readonly maxAbsQ: number;
}

export interface InteractiveSnapshot {
  readonly ok: true;
  readonly result: ExperimentResult;
  readonly naiveFixedD0: SysIdFit;
  readonly unmaskedAtSelected: SysIdFit;
  readonly unmaskedSweep: readonly SysIdFit[] | null;
  readonly stepWaveform: WaveformBundle;
  readonly holdoutWaveform: WaveformBundle;
  readonly idExcludedAtSelected: number;
}

export interface InteractiveErrorSnapshot {
  readonly ok: false;
  readonly errorCode: SysIdErrorCode;
  readonly errorMessage: string;
  readonly config: ExperimentConfig;
  readonly idSaturatedCount: number;
  readonly idSaturationRatio: number;
}

export type PlaygroundSnapshot = InteractiveSnapshot | InteractiveErrorSnapshot;

// ---------------------------------------------------------------------------
// Strict validation helpers (mirroring actuator_model.py)
// ---------------------------------------------------------------------------

export function requireFiniteReal(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${name} must be a finite real number (not bool), got ${String(value)}.`);
  }
  return value;
}

export function requireInt(value: unknown, name: string, minimum = 0): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new Error(`${name} must be an integer (not bool), got ${String(value)}.`);
  }
  if (value < minimum) {
    throw new Error(`${name} must be >= ${minimum}, got ${value}.`);
  }
  return value;
}

export function clipScalar(value: number, lower: number, upper: number): number {
  if (value < lower) return lower;
  if (value > upper) return upper;
  return value;
}

export function validateActuatorParams(params: ActuatorParams): ActuatorParams {
  const inertia = requireFiniteReal(params.inertia, 'inertia');
  const viscousDamping = requireFiniteReal(params.viscousDamping, 'viscous_damping');
  const coulombFriction = requireFiniteReal(params.coulombFriction, 'coulomb_friction');
  const frictionVelScale = requireFiniteReal(params.frictionVelScale, 'friction_vel_scale');
  const tauMax = requireFiniteReal(params.tauMax, 'tau_max');
  const delayTicks = requireInt(params.delayTicks, 'delay_ticks', 0);

  if (inertia <= 0.0) throw new Error(`inertia must be > 0, got ${inertia}.`);
  if (viscousDamping < 0.0) throw new Error(`viscous_damping must be >= 0, got ${viscousDamping}.`);
  if (coulombFriction < 0.0) throw new Error(`coulomb_friction must be >= 0, got ${coulombFriction}.`);
  if (frictionVelScale <= 0.0) throw new Error(`friction_vel_scale must be > 0, got ${frictionVelScale}.`);
  if (tauMax <= 0.0) throw new Error(`tau_max must be > 0, got ${tauMax}.`);

  return {
    inertia,
    viscousDamping,
    coulombFriction,
    frictionVelScale,
    tauMax,
    delayTicks,
  };
}

export function validateNoiseConfig(noise: SensorNoiseConfig): SensorNoiseConfig {
  const qStd = requireFiniteReal(noise.qStd, 'q_std');
  const dqStd = requireFiniteReal(noise.dqStd, 'dq_std');
  const tauStd = requireFiniteReal(noise.tauStd, 'tau_std');
  if (qStd < 0.0 || dqStd < 0.0 || tauStd < 0.0) {
    throw new Error('Sensor noise standard deviations must be >= 0.');
  }
  return {qStd, dqStd, tauStd};
}

// ---------------------------------------------------------------------------
// Deterministic CPython-compatible MT19937 + Box-Muller gauss() PRNG
// Matches CPython Modules/_randommodule.c and Lib/random.py Random.gauss
// ---------------------------------------------------------------------------

const MT_N = 624;
const MT_M = 397;
const MT_MATRIX_A = 0x9908b0df;
const MT_UPPER_MASK = 0x80000000;
const MT_LOWER_MASK = 0x7fffffff;
const MT_MAG01 = new Uint32Array([0x0, MT_MATRIX_A]);
const TWO_PI = 2.0 * Math.PI;
const INV_RES53 = 1.0 / 9007199254740992.0;

export class PythonRandom {
  private readonly mt = new Uint32Array(MT_N);
  private mti = MT_N + 1;
  private gaussNext: number | null = null;

  constructor(seed: number) {
    const s = requireInt(seed, 'seed', 0);
    const key: number[] = [];
    if (s === 0) {
      key.push(0);
    } else {
      let rem = BigInt(s);
      while (rem > 0n) {
        key.push(Number(rem & 0xffffffffn));
        rem >>= 32n;
      }
    }
    this.initByArray(key);
  }

  private initGenrand(s: number): void {
    this.mt[0] = s >>> 0;
    for (let i = 1; i < MT_N; i++) {
      const prev = this.mt[i - 1] ^ (this.mt[i - 1] >>> 30);
      this.mt[i] = (Math.imul(1812433253, prev) + i) >>> 0;
    }
    this.mti = MT_N;
  }

  private initByArray(initKey: readonly number[]): void {
    this.initGenrand(19650218);
    let i = 1;
    let j = 0;
    const keyLen = initKey.length;
    let k = MT_N > keyLen ? MT_N : keyLen;
    for (; k > 0; k--) {
      const prev = this.mt[i - 1] ^ (this.mt[i - 1] >>> 30);
      this.mt[i] = ((this.mt[i] ^ Math.imul(prev, 1664525)) + (initKey[j] >>> 0) + j) >>> 0;
      i++;
      j++;
      if (i >= MT_N) {
        this.mt[0] = this.mt[MT_N - 1];
        i = 1;
      }
      if (j >= keyLen) {
        j = 0;
      }
    }
    for (k = MT_N - 1; k > 0; k--) {
      const prev = this.mt[i - 1] ^ (this.mt[i - 1] >>> 30);
      this.mt[i] = ((this.mt[i] ^ Math.imul(prev, 1566083941)) - i) >>> 0;
      i++;
      if (i >= MT_N) {
        this.mt[0] = this.mt[MT_N - 1];
        i = 1;
      }
    }
    this.mt[0] = 0x80000000;
    this.gaussNext = null;
  }

  genrandUint32(): number {
    let y: number;
    if (this.mti >= MT_N) {
      let kk = 0;
      for (; kk < MT_N - MT_M; kk++) {
        y = ((this.mt[kk] & MT_UPPER_MASK) | (this.mt[kk + 1] & MT_LOWER_MASK)) >>> 0;
        this.mt[kk] = (this.mt[kk + MT_M] ^ (y >>> 1) ^ MT_MAG01[y & 0x1]) >>> 0;
      }
      for (; kk < MT_N - 1; kk++) {
        y = ((this.mt[kk] & MT_UPPER_MASK) | (this.mt[kk + 1] & MT_LOWER_MASK)) >>> 0;
        this.mt[kk] = (this.mt[kk + (MT_M - MT_N)] ^ (y >>> 1) ^ MT_MAG01[y & 0x1]) >>> 0;
      }
      y = ((this.mt[MT_N - 1] & MT_UPPER_MASK) | (this.mt[0] & MT_LOWER_MASK)) >>> 0;
      this.mt[MT_N - 1] = (this.mt[MT_M - 1] ^ (y >>> 1) ^ MT_MAG01[y & 0x1]) >>> 0;
      this.mti = 0;
    }

    y = this.mt[this.mti++];
    y ^= y >>> 11;
    y ^= (y << 7) & 0x9d2c5680;
    y ^= (y << 15) & 0xefc60000;
    y ^= y >>> 18;
    return y >>> 0;
  }

  random(): number {
    const a = this.genrandUint32() >>> 5;
    const b = this.genrandUint32() >>> 6;
    return (a * 67108864.0 + b) * INV_RES53;
  }

  gauss(mu = 0.0, sigma = 1.0): number {
    let z = this.gaussNext;
    this.gaussNext = null;
    if (z === null) {
      const x2pi = this.random() * TWO_PI;
      const g2rad = Math.sqrt(-2.0 * Math.log(1.0 - this.random()));
      z = Math.cos(x2pi) * g2rad;
      this.gaussNext = Math.sin(x2pi) * g2rad;
    }
    return mu + z * sigma;
  }
}

// ---------------------------------------------------------------------------
// FIFO Discrete Delay Queue & 1-DoF Actuator ODE
// ---------------------------------------------------------------------------

export class DiscreteDelayQueue {
  private readonly delay: number;
  private readonly buf: Float64Array;
  private head = 0;

  constructor(delayTicks: number, fillValue = 0.0) {
    this.delay = requireInt(delayTicks, 'delay_ticks', 0);
    this.buf = new Float64Array(this.delay + 1);
    this.reset(fillValue);
  }

  get delayTicks(): number {
    return this.delay;
  }

  get capacity(): number {
    return this.delay + 1;
  }

  reset(fillValue = 0.0): void {
    const fill = requireFiniteReal(fillValue, 'fill_value');
    this.buf.fill(fill);
    this.head = 0;
  }

  pushAndPop(value: number): number {
    const u = requireFiniteReal(value, 'value');
    // Match deque(maxlen=d+1): append u at tail, drop oldest if full, return new head.
    // Equivalent on a ring buffer of length d+1: overwrite head slot, advance head modulo len, return buf[head].
    this.buf[this.head] = u;
    this.head = (this.head + 1) % this.buf.length;
    return this.buf[this.head];
  }
}

export function smoothFriction(dq: number, tauC: number, v0: number): number {
  return tauC * Math.tanh(dq / v0);
}

export function actuatorAccel(qDot: number, tauEff: number, params: ActuatorParams): number {
  const tauFric = smoothFriction(qDot, params.coulombFriction, params.frictionVelScale);
  return (tauEff - params.viscousDamping * qDot - tauFric) / params.inertia;
}

export function inverseDynamicsTorque(
  dq: number,
  ddq: number,
  inertia: number,
  viscousDamping: number,
  coulombFriction: number,
  frictionVelScale: number,
): number {
  const j = requireFiniteReal(inertia, 'inertia');
  const b = requireFiniteReal(viscousDamping, 'viscous_damping');
  const tauC = requireFiniteReal(coulombFriction, 'coulomb_friction');
  const v0 = requireFiniteReal(frictionVelScale, 'friction_vel_scale');
  const vel = requireFiniteReal(dq, 'dq');
  const acc = requireFiniteReal(ddq, 'ddq');
  if (v0 <= 0.0) throw new Error(`friction_vel_scale must be > 0, got ${v0}.`);
  return j * acc + b * vel + smoothFriction(vel, tauC, v0);
}

export function rk4StepZoh(
  q: number,
  dq: number,
  tauEff: number,
  params: ActuatorParams,
  dt: number,
  substeps = 8,
): readonly [number, number] {
  let qCur = requireFiniteReal(q, 'q');
  let dqCur = requireFiniteReal(dq, 'dq');
  const tau = requireFiniteReal(tauEff, 'tau_eff');
  const stepDt = requireFiniteReal(dt, 'dt');
  const nSub = requireInt(substeps, 'substeps', 1);
  if (stepDt <= 0.0) throw new Error(`dt must be > 0, got ${stepDt}.`);

  const h = stepDt / nSub;
  const halfH = 0.5 * h;
  const sixthH = h / 6.0;
  for (let i = 0; i < nSub; i++) {
    const k1Q = dqCur;
    const k1Dq = actuatorAccel(dqCur, tau, params);

    const dq2 = dqCur + halfH * k1Dq;
    const k2Q = dq2;
    const k2Dq = actuatorAccel(dq2, tau, params);

    const dq3 = dqCur + halfH * k2Dq;
    const k3Q = dq3;
    const k3Dq = actuatorAccel(dq3, tau, params);

    const dq4 = dqCur + h * k3Dq;
    const k4Q = dq4;
    const k4Dq = actuatorAccel(dq4, tau, params);

    qCur += sixthH * (k1Q + 2.0 * k2Q + 2.0 * k3Q + k4Q);
    dqCur += sixthH * (k1Dq + 2.0 * k2Dq + 2.0 * k3Dq + k4Dq);
  }
  if (!Number.isFinite(qCur) || !Number.isFinite(dqCur)) {
    throw new Error('RK4 integration produced non-finite state.');
  }
  return [qCur, dqCur];
}

// ---------------------------------------------------------------------------
// Reference trajectory generators
// ---------------------------------------------------------------------------

export function makeMultisineReference(
  components: readonly (readonly [number, number, number])[],
  offset = 0.0,
): ReferenceFn {
  if (components.length === 0) throw new Error('components must be non-empty.');
  const parsed = components.map(([amp, freq, phase], idx) => {
    const a = requireFiniteReal(amp, `components[${idx}].amp`);
    const f = requireFiniteReal(freq, `components[${idx}].freq`);
    const p = requireFiniteReal(phase, `components[${idx}].phase`);
    if (f < 0.0) throw new Error(`components[${idx}].freq must be >= 0, got ${f}.`);
    return [a, 2.0 * Math.PI * f, p] as const;
  });
  const q0 = requireFiniteReal(offset, 'offset');

  return (t: number) => {
    const timeS = requireFiniteReal(t, 't');
    let qVal = q0;
    let dqVal = 0.0;
    let ddqVal = 0.0;
    for (let i = 0; i < parsed.length; i++) {
      const [amp, omega, phase] = parsed[i];
      const arg = omega * timeS + phase;
      const s = Math.sin(arg);
      const c = Math.cos(arg);
      qVal += amp * s;
      dqVal += amp * omega * c;
      ddqVal -= amp * omega * omega * s;
    }
    return [qVal, dqVal, ddqVal];
  };
}

export function makePoorExcitationReference(
  speedRadS = 0.65,
  startQ = -1.2,
  wobbleAmp = 0.0,
  wobbleFreqHz = 0.15,
): ReferenceFn {
  const v = requireFiniteReal(speedRadS, 'speed_rad_s');
  const q0 = requireFiniteReal(startQ, 'start_q');
  const amp = requireFiniteReal(wobbleAmp, 'wobble_amp');
  const freq = requireFiniteReal(wobbleFreqHz, 'wobble_freq_hz');
  if (freq < 0.0) throw new Error(`wobble_freq_hz must be >= 0, got ${freq}.`);
  const omega = 2.0 * Math.PI * freq;

  return (t: number) => {
    const timeS = requireFiniteReal(t, 't');
    const arg = omega * timeS;
    const qVal = q0 + v * timeS + amp * Math.sin(arg);
    const dqVal = v + amp * omega * Math.cos(arg);
    const ddqVal = -amp * omega * omega * Math.sin(arg);
    return [qVal, dqVal, ddqVal];
  };
}

export function generateRichIdReference(scale = 1.0): ReferenceFn {
  const s = requireFiniteReal(scale, 'scale');
  if (s <= 0.0) throw new Error(`scale must be > 0, got ${s}.`);
  return makeMultisineReference(
    [
      [0.42 * s, 0.37, 0.15],
      [0.24 * s, 0.89, 1.05],
      [0.13 * s, 1.73, 2.2],
      [0.065 * s, 2.91, 0.6],
    ],
    0.0,
  );
}

export function generateHoldoutReference(scale = 1.0): ReferenceFn {
  const s = requireFiniteReal(scale, 'scale');
  if (s <= 0.0) throw new Error(`scale must be > 0, got ${s}.`);
  return makeMultisineReference(
    [
      [0.36 * s, 0.43, 0.9],
      [0.2 * s, 1.11, 2.45],
      [0.11 * s, 2.07, 0.35],
      [0.05 * s, 3.17, 1.7],
    ],
    0.08 * s,
  );
}

/**
 * Smooth C^2 quintic step reference so inertial (ddq), viscous (dq), and
 * Coulomb (tanh(dq/v0)) feedforward terms are all analytically active.
 */
export function makeSmoothStepReference(
  startTimeS = 0.2,
  riseTimeS = 0.38,
  amplitudeRad = 0.8,
): ReferenceFn {
  const t0 = requireFiniteReal(startTimeS, 'start_time_s');
  const tr = requireFiniteReal(riseTimeS, 'rise_time_s');
  const amp = requireFiniteReal(amplitudeRad, 'amplitude_rad');
  if (tr <= 0.0) throw new Error(`rise_time_s must be > 0, got ${tr}.`);
  const invTr = 1.0 / tr;
  const invTr2 = invTr * invTr;

  return (t: number) => {
    const timeS = requireFiniteReal(t, 't');
    if (timeS <= t0) return [0.0, 0.0, 0.0];
    if (timeS >= t0 + tr) return [amp, 0.0, 0.0];
    const u = (timeS - t0) * invTr;
    const u2 = u * u;
    const u3 = u2 * u;
    const u4 = u3 * u;
    const u5 = u4 * u;
    const qVal = amp * (10.0 * u3 - 15.0 * u4 + 6.0 * u5);
    const dqVal = amp * (30.0 * u2 - 60.0 * u3 + 30.0 * u4) * invTr;
    const ddqVal = amp * (60.0 * u - 180.0 * u2 + 120.0 * u3) * invTr2;
    return [qVal, dqVal, ddqVal];
  };
}

// ---------------------------------------------------------------------------
// Closed-loop simulation
// ---------------------------------------------------------------------------

export interface SimulateOptions {
  readonly nSteps: number;
  readonly dt?: number;
  readonly substeps?: number;
  readonly kp?: number;
  readonly kd?: number;
  readonly ffParams?: readonly [number, number, number] | null;
  readonly ffLeadTicks?: number;
  readonly noise?: SensorNoiseConfig | null;
  readonly seed?: number;
  readonly q0?: number | null;
  readonly dq0?: number | null;
  readonly satTol?: number;
}

export function simulateActuator(
  rawParams: ActuatorParams,
  referenceFn: ReferenceFn,
  opts: SimulateOptions,
): SimulationTrace {
  const params = validateActuatorParams(rawParams);
  const steps = requireInt(opts.nSteps, 'n_steps', 5);
  const stepDt = requireFiniteReal(opts.dt ?? DEFAULT_DT, 'dt');
  const nSub = requireInt(opts.substeps ?? DEFAULT_SUBSTEPS, 'substeps', 1);
  const kpV = requireFiniteReal(opts.kp ?? 14.0, 'kp');
  const kdV = requireFiniteReal(opts.kd ?? 0.85, 'kd');
  const lead = requireInt(opts.ffLeadTicks ?? 0, 'ff_lead_ticks', 0);
  const seedI = requireInt(opts.seed ?? 0, 'seed', 0);
  const tol = requireFiniteReal(opts.satTol ?? 1e-9, 'sat_tol');
  if (stepDt <= 0.0) throw new Error(`dt must be > 0, got ${stepDt}.`);
  if (kpV < 0.0 || kdV < 0.0) throw new Error('PD gains kp and kd must be >= 0.');
  if (tol < 0.0) throw new Error(`sat_tol must be >= 0, got ${tol}.`);

  const hasFf = opts.ffParams !== null && opts.ffParams !== undefined;
  let ffJ = 0.0;
  let ffB = 0.0;
  let ffTc = 0.0;
  if (hasFf && opts.ffParams) {
    ffJ = requireFiniteReal(opts.ffParams[0], 'ff_params.J');
    ffB = requireFiniteReal(opts.ffParams[1], 'ff_params.b');
    ffTc = requireFiniteReal(opts.ffParams[2], 'ff_params.tau_c');
  }

  const noiseCfg = opts.noise ? validateNoiseConfig(opts.noise) : {qStd: 0, dqStd: 0, tauStd: 0};
  const rng = new PythonRandom(seedI);
  const delayQ = new DiscreteDelayQueue(params.delayTicks, 0.0);

  const [qRef0, dqRef0] = referenceFn(0.0);
  let qCur = requireFiniteReal(opts.q0 ?? qRef0, 'q0');
  let dqCur = requireFiniteReal(opts.dq0 ?? dqRef0, 'dq0');

  const tArr = new Float64Array(steps);
  const qrArr = new Float64Array(steps);
  const dqrArr = new Float64Array(steps);
  const ddqrArr = new Float64Array(steps);
  const qtArr = new Float64Array(steps);
  const dqtArr = new Float64Array(steps);
  const qmArr = new Float64Array(steps);
  const dqmArr = new Float64Array(steps);
  const tcArr = new Float64Array(steps);
  const tdArr = new Float64Array(steps);
  const teArr = new Float64Array(steps);
  const tmArr = new Float64Array(steps);
  const satArr = new Uint8Array(steps);

  for (let k = 0; k < steps; k++) {
    const tK = k * stepDt;
    const [qR, dqR, ddqR] = referenceFn(tK);
    requireFiniteReal(qR, 'q_ref');
    requireFiniteReal(dqR, 'dq_ref');
    requireFiniteReal(ddqR, 'ddq_ref');

    const qM = qCur + (noiseCfg.qStd > 0.0 ? rng.gauss(0.0, noiseCfg.qStd) : 0.0);
    const dqM = dqCur + (noiseCfg.dqStd > 0.0 ? rng.gauss(0.0, noiseCfg.dqStd) : 0.0);
    const tauNoise = noiseCfg.tauStd > 0.0 ? rng.gauss(0.0, noiseCfg.tauStd) : 0.0;

    let tauFf = 0.0;
    if (hasFf) {
      const tFf = (k + lead) * stepDt;
      const [, dqFf, ddqFf] = referenceFn(tFf);
      tauFf = inverseDynamicsTorque(dqFf, ddqFf, ffJ, ffB, ffTc, params.frictionVelScale);
    }

    const tauCmd = kpV * (qR - qM) + kdV * (dqR - dqM) + tauFf;
    const tauDelayed = delayQ.pushAndPop(tauCmd);
    const tauEff = clipScalar(tauDelayed, -params.tauMax, params.tauMax);
    const isSat = Math.abs(tauDelayed) >= params.tauMax - tol ? 1 : 0;
    const tauM = tauDelayed + tauNoise;

    tArr[k] = tK;
    qrArr[k] = qR;
    dqrArr[k] = dqR;
    ddqrArr[k] = ddqR;
    qtArr[k] = qCur;
    dqtArr[k] = dqCur;
    qmArr[k] = qM;
    dqmArr[k] = dqM;
    tcArr[k] = tauCmd;
    tdArr[k] = tauDelayed;
    teArr[k] = tauEff;
    tmArr[k] = tauM;
    satArr[k] = isSat;

    [qCur, dqCur] = rk4StepZoh(qCur, dqCur, tauEff, params, stepDt, nSub);
  }

  return {
    dt: stepDt,
    substeps: nSub,
    t: tArr,
    qRef: qrArr,
    dqRef: dqrArr,
    ddqRef: ddqrArr,
    qTrue: qtArr,
    dqTrue: dqtArr,
    qMeas: qmArr,
    dqMeas: dqmArr,
    tauCmd: tcArr,
    tauDelayed: tdArr,
    tauEff: teArr,
    tauMeas: tmArr,
    saturated: satArr,
  };
}

// ---------------------------------------------------------------------------
// Numerical linear algebra & SysID core (mirroring sysid.py)
// ---------------------------------------------------------------------------

export function centralDiffAccel(
  dq: ArrayLike<number>,
  dt: number,
): {ddq: Float64Array; firstValidIdx: number; lastValidIdx: number} {
  const stepDt = requireFiniteReal(dt, 'dt');
  if (stepDt <= 0.0) throw new Error(`dt must be > 0, got ${stepDt}.`);
  const n = dq.length;
  if (n < 3) throw new Error(`Need at least 3 samples for central difference, got ${n}.`);
  const ddq = new Float64Array(n);
  const inv2Dt = 0.5 / stepDt;
  for (let k = 1; k < n - 1; k++) {
    const next = requireFiniteReal(dq[k + 1], `dq[${k + 1}]`);
    const prev = requireFiniteReal(dq[k - 1], `dq[${k - 1}]`);
    ddq[k] = (next - prev) * inv2Dt;
  }
  return {ddq, firstValidIdx: 1, lastValidIdx: n - 2};
}

export function jacobiEigenvalues3x3(
  matrix: readonly (readonly [number, number, number])[],
  tol = 1e-13,
  maxSweeps = 64,
): {
  eigenvalues: readonly [number, number, number];
  eigenvectors: readonly [
    readonly [number, number, number],
    readonly [number, number, number],
    readonly [number, number, number],
  ];
} {
  if (matrix.length !== 3 || matrix.some(r => r.length !== 3)) {
    throw new Error('Input matrix must be 3x3.');
  }
  const eps = requireFiniteReal(tol, 'tol');
  if (eps <= 0.0) throw new Error(`tol must be > 0, got ${eps}.`);
  const sweeps = requireInt(maxSweeps, 'max_sweeps', 1);

  const a: number[][] = [
    [
      requireFiniteReal(matrix[0][0], 'matrix[0][0]'),
      requireFiniteReal(matrix[0][1], 'matrix[0][1]'),
      requireFiniteReal(matrix[0][2], 'matrix[0][2]'),
    ],
    [
      requireFiniteReal(matrix[1][0], 'matrix[1][0]'),
      requireFiniteReal(matrix[1][1], 'matrix[1][1]'),
      requireFiniteReal(matrix[1][2], 'matrix[1][2]'),
    ],
    [
      requireFiniteReal(matrix[2][0], 'matrix[2][0]'),
      requireFiniteReal(matrix[2][1], 'matrix[2][1]'),
      requireFiniteReal(matrix[2][2], 'matrix[2][2]'),
    ],
  ];

  for (let i = 0; i < 3; i++) {
    for (let j = i + 1; j < 3; j++) {
      if (Math.abs(a[i][j] - a[j][i]) > 1e-9 * Math.max(1.0, Math.abs(a[i][j]), Math.abs(a[j][i]))) {
        throw new Error(`Input matrix must be symmetric: a[${i}][${j}] != a[${j}][${i}].`);
      }
      const avg = 0.5 * (a[i][j] + a[j][i]);
      a[i][j] = avg;
      a[j][i] = avg;
    }
  }

  const v: number[][] = [
    [1.0, 0.0, 0.0],
    [0.0, 1.0, 0.0],
    [0.0, 0.0, 1.0],
  ];

  const pairs: readonly (readonly [number, number])[] = [
    [0, 1],
    [0, 2],
    [1, 2],
  ];

  for (let iter = 0; iter < sweeps; iter++) {
    let p = pairs[0][0];
    let q = pairs[0][1];
    let off = Math.abs(a[p][q]);
    for (let idx = 1; idx < 3; idx++) {
      const [pi, qi] = pairs[idx];
      const mag = Math.abs(a[pi][qi]);
      if (mag > off) {
        p = pi;
        q = qi;
        off = mag;
      }
    }

    const diagScale = Math.max(1.0, Math.abs(a[0][0]), Math.abs(a[1][1]), Math.abs(a[2][2]));
    if (off <= eps * diagScale) break;

    const app = a[p][p];
    const aqq = a[q][q];
    const apq = a[p][q];
    const tau = (aqq - app) / (2.0 * apq);
    const signTau = tau >= 0.0 ? 1.0 : -1.0;
    const t = signTau / (Math.abs(tau) + Math.sqrt(1.0 + tau * tau));
    const c = 1.0 / Math.sqrt(1.0 + t * t);
    const s = t * c;

    a[p][p] = app - t * apq;
    a[q][q] = aqq + t * apq;
    a[p][q] = 0.0;
    a[q][p] = 0.0;

    const r = 3 - p - q;
    const arp = a[r][p];
    const arq = a[r][q];
    a[r][p] = c * arp - s * arq;
    a[p][r] = a[r][p];
    a[r][q] = s * arp + c * arq;
    a[q][r] = a[r][q];

    for (let row = 0; row < 3; row++) {
      const vrp = v[row][p];
      const vrq = v[row][q];
      v[row][p] = c * vrp - s * vrq;
      v[row][q] = s * vrp + c * vrq;
    }
  }

  const order = [0, 1, 2].sort((i, j) => a[i][i] - a[j][j]);
  return {
    eigenvalues: [a[order[0]][order[0]], a[order[1]][order[1]], a[order[2]][order[2]]],
    eigenvectors: [
      [v[0][order[0]], v[0][order[1]], v[0][order[2]]],
      [v[1][order[0]], v[1][order[1]], v[1][order[2]]],
      [v[2][order[0]], v[2][order[1]], v[2][order[2]]],
    ],
  };
}

export function solveLinear3x3(
  matrix: readonly (readonly [number, number, number])[],
  rhs: readonly [number, number, number],
  pivotTol = 1e-15,
): readonly [number, number, number] {
  const tol = requireFiniteReal(pivotTol, 'pivot_tol');
  if (tol <= 0.0) throw new Error(`pivot_tol must be > 0, got ${tol}.`);

  const aug: number[][] = [0, 1, 2].map(i => [
    requireFiniteReal(matrix[i][0], `matrix[${i}][0]`),
    requireFiniteReal(matrix[i][1], `matrix[${i}][1]`),
    requireFiniteReal(matrix[i][2], `matrix[${i}][2]`),
    requireFiniteReal(rhs[i], `rhs[${i}]`),
  ]);

  for (let col = 0; col < 3; col++) {
    let pivotRow = col;
    let pivotMag = Math.abs(aug[col][col]);
    for (let r = col + 1; r < 3; r++) {
      const mag = Math.abs(aug[r][col]);
      if (mag > pivotMag) {
        pivotRow = r;
        pivotMag = mag;
      }
    }
    if (pivotMag < tol) {
      throw new Error(`Singular or nearly singular 3x3 matrix at column ${col}.`);
    }
    if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }
    const pivot = aug[col][col];
    for (let row = col + 1; row < 3; row++) {
      const factor = aug[row][col] / pivot;
      aug[row][col] = 0.0;
      for (let j = col + 1; j < 4; j++) {
        aug[row][j] -= factor * aug[col][j];
      }
    }
  }

  const x = [0.0, 0.0, 0.0];
  for (let row = 2; row >= 0; row--) {
    let acc = aug[row][3];
    for (let j = row + 1; j < 3; j++) {
      acc -= aug[row][j] * x[j];
    }
    const val = acc / aug[row][row];
    if (!Number.isFinite(val)) {
      throw new Error('Linear solver produced non-finite solution.');
    }
    x[row] = val;
  }
  return [x[0], x[1], x[2]];
}

class SysIdCodedError extends Error {
  readonly code: SysIdErrorCode;
  constructor(code: SysIdErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export interface FitOptions {
  readonly delayTicks: number;
  readonly dMax: number;
  readonly frictionVelScale: number;
  readonly tauMax: number;
  readonly ridgeLambda?: number;
  readonly excludeSaturated?: boolean;
  readonly satTol?: number;
  readonly tauNoiseOffset?: ArrayLike<number> | null;
}

export function fitRidgeForDelay(
  dq: ArrayLike<number>,
  tauCmd: ArrayLike<number>,
  dt: number,
  opts: FitOptions,
): SysIdFit {
  const n = dq.length;
  if (n !== tauCmd.length) {
    throw new SysIdCodedError('INVALID_CONFIG', `dq length (${n}) must equal tau_cmd length (${tauCmd.length}).`);
  }
  const noiseOffset = opts.tauNoiseOffset ?? null;
  if (noiseOffset !== null && noiseOffset.length !== n) {
    throw new SysIdCodedError('INVALID_CONFIG', 'tau_noise_offset length must match dq length.');
  }

  const stepDt = requireFiniteReal(dt, 'dt');
  const d = requireInt(opts.delayTicks, 'delay_ticks', 0);
  const dMax = requireInt(opts.dMax, 'd_max', 0);
  const v0 = requireFiniteReal(opts.frictionVelScale, 'friction_vel_scale');
  const tauMax = requireFiniteReal(opts.tauMax, 'tau_max');
  const lam = requireFiniteReal(opts.ridgeLambda ?? 1e-6, 'ridge_lambda');
  const excludeSaturated = opts.excludeSaturated ?? true;
  const satTol = requireFiniteReal(opts.satTol ?? DEFAULT_SAT_TOL, 'sat_tol');
  if (d > dMax) throw new SysIdCodedError('INVALID_CONFIG', `delay_ticks (${d}) must be <= d_max (${dMax}).`);
  if (v0 <= 0.0 || tauMax <= 0.0 || lam < 0.0 || satTol < 0.0 || n < dMax + 5) {
    throw new SysIdCodedError('INVALID_CONFIG', 'Invalid numerical fit configuration.');
  }

  const {ddq} = centralDiffAccel(dq, stepDt);
  const winStart = dMax + 1;
  const winEnd = n - 2;
  const nWindow = winEnd - winStart + 1;

  const r0Arr: number[] = [];
  const r1Arr: number[] = [];
  const r2Arr: number[] = [];
  const targets: number[] = [];
  let excluded = 0;

  for (let k = winStart; k <= winEnd; k++) {
    const cmdCur = requireFiniteReal(tauCmd[k - d], `tau_cmd[${k - d}]`);
    const cmdPrev = requireFiniteReal(tauCmd[k - d - 1], `tau_cmd[${k - d - 1}]`);
    const isSat = Math.abs(cmdCur) >= tauMax - satTol || Math.abs(cmdPrev) >= tauMax - satTol;
    if (excludeSaturated && isSat) {
      excluded++;
      continue;
    }
    const dqK = requireFiniteReal(dq[k], `dq[${k}]`);
    const tauMid = 0.5 * (cmdCur + cmdPrev);
    const noiseK = noiseOffset !== null ? requireFiniteReal(noiseOffset[k], `tau_noise[${k}]`) : 0.0;
    r0Arr.push(ddq[k]);
    r1Arr.push(dqK);
    r2Arr.push(Math.tanh(dqK / v0));
    targets.push(tauMid + noiseK);
  }

  const nUsed = targets.length;
  if (nUsed < 3) {
    throw new SysIdCodedError(
      'INSUFFICIENT_UNSATURATED_SAMPLES',
      `Only ${nUsed} usable samples remain for delay_ticks=${d} (excluded_saturated=${excluded}); need at least 3.`,
    );
  }

  let sq0 = 0.0;
  let sq1 = 0.0;
  let sq2 = 0.0;
  for (let i = 0; i < nUsed; i++) {
    sq0 += r0Arr[i] * r0Arr[i];
    sq1 += r1Arr[i] * r1Arr[i];
    sq2 += r2Arr[i] * r2Arr[i];
  }
  const s0 = Math.sqrt(sq0);
  const s1 = Math.sqrt(sq1);
  const s2 = Math.sqrt(sq2);
  if (s0 <= 1e-12 || s1 <= 1e-12 || s2 <= 1e-12) {
    throw new SysIdCodedError('DEGENERATE_REGRESSOR', 'Degenerate zero-energy regressor column encountered.');
  }

  let g00 = 0.0;
  let g01 = 0.0;
  let g02 = 0.0;
  let g11 = 0.0;
  let g12 = 0.0;
  let g22 = 0.0;
  let rhs0 = 0.0;
  let rhs1 = 0.0;
  let rhs2 = 0.0;
  for (let i = 0; i < nUsed; i++) {
    const n0 = r0Arr[i] / s0;
    const n1 = r1Arr[i] / s1;
    const n2 = r2Arr[i] / s2;
    const y = targets[i];
    g00 += n0 * n0;
    g01 += n0 * n1;
    g02 += n0 * n2;
    g11 += n1 * n1;
    g12 += n1 * n2;
    g22 += n2 * n2;
    rhs0 += n0 * y;
    rhs1 += n1 * y;
    rhs2 += n2 * y;
  }

  const gram: readonly (readonly [number, number, number])[] = [
    [g00, g01, g02],
    [g01, g11, g12],
    [g02, g12, g22],
  ];
  const {eigenvalues} = jacobiEigenvalues3x3(gram);
  const lamMin = eigenvalues[0];
  const lamMax = eigenvalues[2];
  const kappa = lamMin <= 1e-15 ? 1e12 : Math.sqrt(Math.max(0.0, lamMax) / lamMin);

  const regGram: readonly (readonly [number, number, number])[] = [
    [g00 + lam, g01, g02],
    [g01, g11 + lam, g12],
    [g02, g12, g22 + lam],
  ];

  let thetaNorm: readonly [number, number, number];
  try {
    thetaNorm = solveLinear3x3(regGram, [rhs0, rhs1, rhs2]);
  } catch (err) {
    throw new SysIdCodedError('SINGULAR_SYSTEM', err instanceof Error ? err.message : 'Singular system.');
  }

  const jHat = thetaNorm[0] / s0;
  const bHat = thetaNorm[1] / s1;
  const tcHat = thetaNorm[2] / s2;

  let resEnergy = 0.0;
  for (let i = 0; i < nUsed; i++) {
    const pred = jHat * r0Arr[i] + bHat * r1Arr[i] + tcHat * r2Arr[i];
    const err = targets[i] - pred;
    resEnergy += err * err;
  }
  const mse = resEnergy / nUsed;
  const rmse = Math.sqrt(mse);
  const rawValid =
    Number.isFinite(jHat) &&
    Number.isFinite(bHat) &&
    Number.isFinite(tcHat) &&
    jHat > 0.0 &&
    bHat >= 0.0 &&
    tcHat >= 0.0;

  return {
    delayTicks: d,
    inertiaHat: jHat,
    dampingHat: bHat,
    coulombHat: tcHat,
    rawPhysicallyValid: rawValid,
    nWindowTicks: nWindow,
    nSamplesUsed: nUsed,
    nExcludedSaturated: excluded,
    residualEnergy: resEnergy,
    residualMse: mse,
    residualRmse: rmse,
    conditionNumber: kappa,
    gramEigenvalues: eigenvalues,
    colNorms: [s0, s1, s2],
    ridgeLambda: lam,
    excludeSaturated,
  };
}

export function sweepDelayAndIdentify(
  dq: ArrayLike<number>,
  tauCmd: ArrayLike<number>,
  dt: number,
  opts: Omit<FitOptions, 'delayTicks'>,
): {best: SysIdFit; sweep: readonly SysIdFit[]} {
  const dMax = requireInt(opts.dMax, 'd_max', 0);
  const fits: SysIdFit[] = [];
  for (let d = 0; d <= dMax; d++) {
    fits.push(
      fitRidgeForDelay(dq, tauCmd, dt, {
        ...opts,
        delayTicks: d,
      }),
    );
  }
  let best = fits[0];
  for (let i = 1; i < fits.length; i++) {
    const cur = fits[i];
    if (
      cur.residualMse < best.residualMse ||
      (cur.residualMse === best.residualMse && cur.delayTicks < best.delayTicks)
    ) {
      best = cur;
    }
  }
  return {best, sweep: fits};
}

function rmse(errors: ArrayLike<number>): number {
  if (errors.length === 0) throw new Error('Cannot compute RMSE of empty sequence.');
  let sumSq = 0.0;
  for (let i = 0; i < errors.length; i++) {
    sumSq += errors[i] * errors[i];
  }
  return Math.sqrt(sumSq / errors.length);
}

function downsampleWaveform(
  t: Float64Array,
  qRef: Float64Array,
  qBefore: Float64Array,
  qAfter: Float64Array,
  targetPoints = 180,
): readonly WaveformPoint[] {
  const n = t.length;
  if (n <= targetPoints) {
    const pts: WaveformPoint[] = [];
    for (let i = 0; i < n; i++) {
      pts.push({t: t[i], qRef: qRef[i], qBefore: qBefore[i], qAfter: qAfter[i]});
    }
    return pts;
  }
  const pts: WaveformPoint[] = [];
  const step = (n - 1) / (targetPoints - 1);
  for (let j = 0; j < targetPoints; j++) {
    const idx = Math.round(j * step);
    pts.push({t: t[idx], qRef: qRef[idx], qBefore: qBefore[idx], qAfter: qAfter[idx]});
  }
  return pts;
}

function computeWaveformBundle(
  clBefore: SimulationTrace,
  clAfter: SimulationTrace,
  winStart: number,
  winEnd: number,
): WaveformBundle {
  const count = winEnd - winStart + 1;
  const qErrBefore = new Float64Array(count);
  const qErrAfter = new Float64Array(count);
  const dqErrBefore = new Float64Array(count);
  const dqErrAfter = new Float64Array(count);
  let maxAbsQ = 0.1;

  for (let i = 0; i < clBefore.t.length; i++) {
    const m = Math.max(
      Math.abs(clBefore.qRef[i]),
      Math.abs(clBefore.qTrue[i]),
      Math.abs(clAfter.qTrue[i]),
    );
    if (Number.isFinite(m) && m > maxAbsQ) {
      maxAbsQ = m;
    }
  }

  for (let k = winStart; k <= winEnd; k++) {
    const idx = k - winStart;
    qErrBefore[idx] = clBefore.qRef[k] - clBefore.qTrue[k];
    qErrAfter[idx] = clAfter.qRef[k] - clAfter.qTrue[k];
    dqErrBefore[idx] = clBefore.dqRef[k] - clBefore.dqTrue[k];
    dqErrAfter[idx] = clAfter.dqRef[k] - clAfter.dqTrue[k];
  }

  const qRmseBefore = rmse(qErrBefore);
  const qRmseAfter = rmse(qErrAfter);
  const dqRmseBefore = rmse(dqErrBefore);
  const dqRmseAfter = rmse(dqErrAfter);
  const qReductionPct =
    qRmseBefore <= 1e-15 ? 0.0 : (100.0 * (qRmseBefore - qRmseAfter)) / qRmseBefore;

  return {
    points: downsampleWaveform(clBefore.t, clBefore.qRef, clBefore.qTrue, clAfter.qTrue, 180),
    qRmseBefore,
    qRmseAfter,
    dqRmseBefore,
    dqRmseAfter,
    qReductionPct,
    durationS: clBefore.t[clBefore.t.length - 1],
    maxAbsQ,
  };
}

function evaluateHoldoutInternal(
  cfg: ExperimentConfig,
  fit: SysIdFit,
  evalRef: ReferenceFn,
): {holdout: HoldoutEval; holdoutWaveform: WaveformBundle} {
  const [j0, b0, tc0, d0] = cfg.initialGuess;

  // 1. Open-loop one-step inverse-dynamics prediction on identical held-out trace
  const openTrace = simulateActuator(cfg.trueParams, evalRef, {
    nSteps: cfg.nEvalSteps,
    dt: cfg.dt,
    substeps: cfg.substeps,
    kp: cfg.evalKp,
    kd: cfg.evalKd,
    ffParams: null,
    noise: cfg.noise,
    seed: cfg.evalSeed,
  });
  const {ddq: ddqMeas} = centralDiffAccel(openTrace.dqMeas, cfg.dt);
  const winStart = cfg.dMax + 1;
  const winEnd = cfg.nEvalSteps - 2;

  let resBeforeSq = 0.0;
  let resAfterSq = 0.0;
  let nEval = 0;

  for (let k = winStart; k <= winEnd; k++) {
    const predBefore = inverseDynamicsTorque(
      openTrace.dqMeas[k],
      ddqMeas[k],
      j0,
      b0,
      tc0,
      cfg.trueParams.frictionVelScale,
    );
    const predAfter = inverseDynamicsTorque(
      openTrace.dqMeas[k],
      ddqMeas[k],
      fit.inertiaHat,
      fit.dampingHat,
      fit.coulombHat,
      cfg.trueParams.frictionVelScale,
    );
    const cmdBCur = k - d0 >= 0 ? openTrace.tauCmd[k - d0] : 0.0;
    const cmdBPrev = k - d0 - 1 >= 0 ? openTrace.tauCmd[k - d0 - 1] : 0.0;
    const cmdACur = k - fit.delayTicks >= 0 ? openTrace.tauCmd[k - fit.delayTicks] : 0.0;
    const cmdAPrev = k - fit.delayTicks - 1 >= 0 ? openTrace.tauCmd[k - fit.delayTicks - 1] : 0.0;
    const tauEffMid = 0.5 * (openTrace.tauEff[k] + openTrace.tauEff[k - 1]);
    const isSatPair = openTrace.saturated[k] === 1 || openTrace.saturated[k - 1] === 1;
    const targetBefore = isSatPair ? tauEffMid : 0.5 * (cmdBCur + cmdBPrev);
    const targetAfter = isSatPair ? tauEffMid : 0.5 * (cmdACur + cmdAPrev);

    const errBefore = targetBefore - predBefore;
    const errAfter = targetAfter - predAfter;
    resBeforeSq += errBefore * errBefore;
    resAfterSq += errAfter * errAfter;
    nEval++;
  }

  const rmseBefore = Math.sqrt(resBeforeSq / nEval);
  const rmseAfter = Math.sqrt(resAfterSq / nEval);
  const energyRed =
    resBeforeSq <= 1e-15 ? 0.0 : (100.0 * (resBeforeSq - resAfterSq)) / resBeforeSq;

  // 2. Closed-loop PD + feedforward tracking RMSE on the true actuator
  const clBefore = simulateActuator(cfg.trueParams, evalRef, {
    nSteps: cfg.nEvalSteps,
    dt: cfg.dt,
    substeps: cfg.substeps,
    kp: cfg.evalKp,
    kd: cfg.evalKd,
    ffParams: [j0, b0, tc0],
    ffLeadTicks: d0,
    noise: cfg.noise,
    seed: cfg.evalSeed + 1000,
  });
  const clAfter = simulateActuator(cfg.trueParams, evalRef, {
    nSteps: cfg.nEvalSteps,
    dt: cfg.dt,
    substeps: cfg.substeps,
    kp: cfg.evalKp,
    kd: cfg.evalKd,
    ffParams: [fit.inertiaHat, fit.dampingHat, fit.coulombHat],
    ffLeadTicks: fit.delayTicks,
    noise: cfg.noise,
    seed: cfg.evalSeed + 1000,
  });

  const holdoutWaveform = computeWaveformBundle(clBefore, clAfter, winStart, winEnd);
  return {
    holdout: {
      windowStart: winStart,
      windowEnd: winEnd,
      residualEnergyBefore: resBeforeSq,
      residualEnergyAfter: resAfterSq,
      residualRmseBefore: rmseBefore,
      residualRmseAfter: rmseAfter,
      energyReductionPct: energyRed,
      trackingQRmseBefore: holdoutWaveform.qRmseBefore,
      trackingQRmseAfter: holdoutWaveform.qRmseAfter,
      trackingDqRmseBefore: holdoutWaveform.dqRmseBefore,
      trackingDqRmseAfter: holdoutWaveform.dqRmseAfter,
      trackingRmseReductionPct: holdoutWaveform.qReductionPct,
    },
    holdoutWaveform,
  };
}

// ---------------------------------------------------------------------------
// Canonical 4 experiment presets (exact 1:1 mirror of sysid.py)
// ---------------------------------------------------------------------------

export function getExperimentConfig(name: ExperimentName): ExperimentConfig {
  const baseNoise: SensorNoiseConfig = {qStd: 0.0005, dqStd: 0.004, tauStd: 0.015};
  const initialGuess: readonly [number, number, number, number] = [0.018, 0.06, 0.1, 0];

  switch (name) {
    case 'nominal_id':
      return {
        name: 'nominal_id',
        trueParams: {
          inertia: 0.032,
          viscousDamping: 0.18,
          coulombFriction: 0.35,
          frictionVelScale: DEFAULT_FRICTION_VEL_SCALE,
          tauMax: 8.0,
          delayTicks: 2,
        },
        initialGuess,
        dt: DEFAULT_DT,
        substeps: DEFAULT_SUBSTEPS,
        nIdSteps: DEFAULT_N_ID_STEPS,
        nEvalSteps: DEFAULT_N_EVAL_STEPS,
        dMax: DEFAULT_D_MAX,
        ridgeLambda: 1e-6,
        kappaWarnThreshold: KAPPA_WARN_THRESHOLD,
        idKp: 12.0,
        idKd: 0.7,
        evalKp: 10.0,
        evalKd: 0.6,
        noise: baseNoise,
        idSeed: 42,
        evalSeed: 142,
        excludeSaturated: true,
        excitationKind: 'rich',
        excitationScale: 1.0,
        poorWobbleAmp: 0.002,
        satTol: DEFAULT_SAT_TOL,
      };
    case 'delay_mismatch':
      return {
        name: 'delay_mismatch',
        trueParams: {
          inertia: 0.032,
          viscousDamping: 0.18,
          coulombFriction: 0.35,
          frictionVelScale: DEFAULT_FRICTION_VEL_SCALE,
          tauMax: 8.0,
          delayTicks: 3,
        },
        initialGuess,
        dt: DEFAULT_DT,
        substeps: DEFAULT_SUBSTEPS,
        nIdSteps: DEFAULT_N_ID_STEPS,
        nEvalSteps: DEFAULT_N_EVAL_STEPS,
        dMax: DEFAULT_D_MAX,
        ridgeLambda: 1e-6,
        kappaWarnThreshold: KAPPA_WARN_THRESHOLD,
        idKp: 12.0,
        idKd: 0.7,
        evalKp: 10.0,
        evalKd: 0.6,
        noise: baseNoise,
        idSeed: 43,
        evalSeed: 143,
        excludeSaturated: true,
        excitationKind: 'rich',
        excitationScale: 1.0,
        poorWobbleAmp: 0.002,
        satTol: DEFAULT_SAT_TOL,
      };
    case 'friction_saturation':
      return {
        name: 'friction_saturation',
        trueParams: {
          inertia: 0.032,
          viscousDamping: 0.22,
          coulombFriction: 0.72,
          frictionVelScale: DEFAULT_FRICTION_VEL_SCALE,
          tauMax: 2.2,
          delayTicks: 1,
        },
        initialGuess,
        dt: DEFAULT_DT,
        substeps: DEFAULT_SUBSTEPS,
        nIdSteps: DEFAULT_N_ID_STEPS,
        nEvalSteps: DEFAULT_N_EVAL_STEPS,
        dMax: DEFAULT_D_MAX,
        ridgeLambda: 1e-6,
        kappaWarnThreshold: KAPPA_WARN_THRESHOLD,
        idKp: 18.0,
        idKd: 0.9,
        evalKp: 10.0,
        evalKd: 0.6,
        noise: baseNoise,
        idSeed: 44,
        evalSeed: 144,
        excludeSaturated: true,
        excitationKind: 'rich',
        excitationScale: 1.35,
        poorWobbleAmp: 0.002,
        satTol: DEFAULT_SAT_TOL,
      };
    case 'excitation_poor':
      return {
        name: 'excitation_poor',
        trueParams: {
          inertia: 0.032,
          viscousDamping: 0.18,
          coulombFriction: 0.35,
          frictionVelScale: DEFAULT_FRICTION_VEL_SCALE,
          tauMax: 8.0,
          delayTicks: 1,
        },
        initialGuess,
        dt: DEFAULT_DT,
        substeps: DEFAULT_SUBSTEPS,
        nIdSteps: DEFAULT_N_ID_STEPS,
        nEvalSteps: DEFAULT_N_EVAL_STEPS,
        dMax: DEFAULT_D_MAX,
        ridgeLambda: 1e-6,
        kappaWarnThreshold: KAPPA_WARN_THRESHOLD,
        idKp: 12.0,
        idKd: 0.7,
        evalKp: 10.0,
        evalKd: 0.6,
        noise: baseNoise,
        idSeed: 45,
        evalSeed: 145,
        excludeSaturated: true,
        excitationKind: 'poor',
        excitationScale: 1.0,
        poorWobbleAmp: 0.002,
        satTol: DEFAULT_SAT_TOL,
      };
  }
}

export function createPresetParams(preset: ExperimentName): PlaygroundParams {
  const cfg = getExperimentConfig(preset);
  return {
    preset,
    delayTicks: cfg.trueParams.delayTicks,
    coulombFriction: cfg.trueParams.coulombFriction,
    ridgeLambdaExp: Math.log10(cfg.ridgeLambda),
    excitationAmp: cfg.excitationKind === 'poor' ? cfg.poorWobbleAmp : cfg.excitationScale,
    excludeSaturated: cfg.excludeSaturated,
  };
}

function buildIdReference(cfg: ExperimentConfig): ReferenceFn {
  if (cfg.excitationKind === 'rich') {
    return generateRichIdReference(cfg.excitationScale);
  }
  return makePoorExcitationReference(0.8, -2.0, cfg.poorWobbleAmp, 0.2);
}

function buildWarningCodes(
  cfg: ExperimentConfig,
  selectedFit: SysIdFit,
  satRatio: number,
): readonly SysIdWarningCode[] {
  const codes: SysIdWarningCode[] = [];
  if (selectedFit.conditionNumber > cfg.kappaWarnThreshold) {
    codes.push('HIGH_CONDITION_NUMBER');
  }
  if (!selectedFit.rawPhysicallyValid) {
    codes.push('UNPHYSICAL_RAW_ESTIMATE');
  }
  if (satRatio > 0.0) {
    codes.push('SATURATION_DETECTED');
  }
  return codes;
}

function executeFromConfig(cfg: ExperimentConfig): {
  result: ExperimentResult;
  naiveFixedD0: SysIdFit;
  unmaskedAtSelected: SysIdFit;
  unmaskedSweep: readonly SysIdFit[] | null;
  holdoutWaveform: WaveformBundle;
} {
  const idRef = buildIdReference(cfg);
  const evalRef = generateHoldoutReference(cfg.name === 'friction_saturation' ? 0.85 : 1.0);

  const idTrace = simulateActuator(cfg.trueParams, idRef, {
    nSteps: cfg.nIdSteps,
    dt: cfg.dt,
    substeps: cfg.substeps,
    kp: cfg.idKp,
    kd: cfg.idKd,
    ffParams: null,
    noise: cfg.noise,
    seed: cfg.idSeed,
    satTol: cfg.satTol,
  });

  const tauNoiseOffset = new Float64Array(cfg.nIdSteps);
  let satCount = 0;
  for (let k = 0; k < cfg.nIdSteps; k++) {
    tauNoiseOffset[k] = idTrace.tauMeas[k] - idTrace.tauDelayed[k];
    if (idTrace.saturated[k] === 1) satCount++;
  }
  const satRatio = satCount / cfg.nIdSteps;

  const {best: selectedFit, sweep: delaySweep} = sweepDelayAndIdentify(
    idTrace.dqMeas,
    idTrace.tauCmd,
    cfg.dt,
    {
      dMax: cfg.dMax,
      frictionVelScale: cfg.trueParams.frictionVelScale,
      tauMax: cfg.trueParams.tauMax,
      ridgeLambda: cfg.ridgeLambda,
      excludeSaturated: cfg.excludeSaturated,
      satTol: cfg.satTol,
      tauNoiseOffset,
    },
  );

  const naiveFixedD0 = delaySweep[0];
  const unmaskedAtSelected = cfg.excludeSaturated
    ? fitRidgeForDelay(idTrace.dqMeas, idTrace.tauCmd, cfg.dt, {
        delayTicks: selectedFit.delayTicks,
        dMax: cfg.dMax,
        frictionVelScale: cfg.trueParams.frictionVelScale,
        tauMax: cfg.trueParams.tauMax,
        ridgeLambda: cfg.ridgeLambda,
        excludeSaturated: false,
        satTol: cfg.satTol,
        tauNoiseOffset,
      })
    : selectedFit;

  let unmaskedSweep: readonly SysIdFit[] | null = null;
  if (cfg.excludeSaturated && satCount > 0) {
    unmaskedSweep = sweepDelayAndIdentify(idTrace.dqMeas, idTrace.tauCmd, cfg.dt, {
      dMax: cfg.dMax,
      frictionVelScale: cfg.trueParams.frictionVelScale,
      tauMax: cfg.trueParams.tauMax,
      ridgeLambda: cfg.ridgeLambda,
      excludeSaturated: false,
      satTol: cfg.satTol,
      tauNoiseOffset,
    }).sweep;
  }

  let baselineFit: SysIdFit | null = null;
  let baselineLabel: 'naive_fixed_d0' | 'unmasked_saturated' | null = null;
  if (cfg.name === 'delay_mismatch') {
    baselineLabel = 'naive_fixed_d0';
    baselineFit = naiveFixedD0;
  } else if (cfg.name === 'friction_saturation') {
    baselineLabel = 'unmasked_saturated';
    baselineFit = unmaskedAtSelected;
  }

  const {holdout, holdoutWaveform} = evaluateHoldoutInternal(cfg, selectedFit, evalRef);

  const tp = cfg.trueParams;
  const paramRelErrors: ParamRelErrors = {
    inertia: Math.abs(selectedFit.inertiaHat - tp.inertia) / tp.inertia,
    viscousDamping:
      tp.viscousDamping > 0.0
        ? Math.abs(selectedFit.dampingHat - tp.viscousDamping) / tp.viscousDamping
        : Math.abs(selectedFit.dampingHat),
    coulombFriction:
      tp.coulombFriction > 0.0
        ? Math.abs(selectedFit.coulombHat - tp.coulombFriction) / tp.coulombFriction
        : Math.abs(selectedFit.coulombHat),
  };

  const warningCodes = buildWarningCodes(cfg, selectedFit, satRatio);
  const calibrated =
    selectedFit.rawPhysicallyValid && selectedFit.conditionNumber <= cfg.kappaWarnThreshold;

  return {
    result: {
      config: cfg,
      selectedFit,
      delaySweep,
      baselineFit,
      baselineLabel,
      holdout,
      idSaturatedCount: satCount,
      idSaturationRatio: satRatio,
      paramRelErrors,
      calibrated,
      warningCodes,
    },
    naiveFixedD0,
    unmaskedAtSelected,
    unmaskedSweep,
    holdoutWaveform,
  };
}

/** Canonical end-to-end runner matching python3 run_sandbox.py --experiment <name> --json. */
export function runExperiment(name: ExperimentName): ExperimentResult {
  return executeFromConfig(getExperimentConfig(name)).result;
}

/** Compute interactive snapshot with arbitrary slider overrides and closed-loop step comparison. */
export function evaluatePlaygroundSnapshot(params: PlaygroundParams): PlaygroundSnapshot {
  const baseCfg = getExperimentConfig(params.preset);
  const cfg: ExperimentConfig = {
    ...baseCfg,
    trueParams: {
      ...baseCfg.trueParams,
      delayTicks: clipScalar(Math.round(params.delayTicks), 0, baseCfg.dMax),
      coulombFriction: clipScalar(params.coulombFriction, 0.0, 1.5),
    },
    ridgeLambda: Math.pow(10, clipScalar(params.ridgeLambdaExp, -9, 0)),
    excludeSaturated: params.excludeSaturated,
    excitationScale:
      baseCfg.excitationKind === 'rich'
        ? clipScalar(params.excitationAmp, 0.2, 2.0)
        : baseCfg.excitationScale,
    poorWobbleAmp:
      baseCfg.excitationKind === 'poor'
        ? clipScalar(params.excitationAmp, 0.0, 0.35)
        : baseCfg.poorWobbleAmp,
  };

  try {
    const bundle = executeFromConfig(cfg);
    const stepSteps = 320; // 1.60 s smooth step response
    const stepRef = makeSmoothStepReference(0.18, 0.34, 0.85);
    const [j0, b0, tc0, d0] = cfg.initialGuess;
    const sf = bundle.result.selectedFit;

    const clStepBefore = simulateActuator(cfg.trueParams, stepRef, {
      nSteps: stepSteps,
      dt: cfg.dt,
      substeps: cfg.substeps,
      kp: cfg.evalKp,
      kd: cfg.evalKd,
      ffParams: [j0, b0, tc0],
      ffLeadTicks: d0,
      noise: cfg.noise,
      seed: cfg.evalSeed + 2000,
    });
    const clStepAfter = simulateActuator(cfg.trueParams, stepRef, {
      nSteps: stepSteps,
      dt: cfg.dt,
      substeps: cfg.substeps,
      kp: cfg.evalKp,
      kd: cfg.evalKd,
      ffParams: [sf.inertiaHat, sf.dampingHat, sf.coulombHat],
      ffLeadTicks: sf.delayTicks,
      noise: cfg.noise,
      seed: cfg.evalSeed + 2000,
    });

    const stepWaveform = computeWaveformBundle(
      clStepBefore,
      clStepAfter,
      cfg.dMax + 1,
      stepSteps - 2,
    );

    return {
      ok: true,
      result: bundle.result,
      naiveFixedD0: bundle.naiveFixedD0,
      unmaskedAtSelected: bundle.unmaskedAtSelected,
      unmaskedSweep: bundle.unmaskedSweep,
      stepWaveform,
      holdoutWaveform: bundle.holdoutWaveform,
      idExcludedAtSelected: sf.nExcludedSaturated,
    };
  } catch (err) {
    const idRef = buildIdReference(cfg);
    const trace = simulateActuator(cfg.trueParams, idRef, {
      nSteps: cfg.nIdSteps,
      dt: cfg.dt,
      substeps: cfg.substeps,
      kp: cfg.idKp,
      kd: cfg.idKd,
      ffParams: null,
      noise: cfg.noise,
      seed: cfg.idSeed,
      satTol: cfg.satTol,
    });
    let satCount = 0;
    for (let k = 0; k < cfg.nIdSteps; k++) {
      if (trace.saturated[k] === 1) satCount++;
    }
    const code: SysIdErrorCode =
      err instanceof SysIdCodedError ? err.code : 'INVALID_CONFIG';
    return {
      ok: false,
      errorCode: code,
      errorMessage: err instanceof Error ? err.message : String(err),
      config: cfg,
      idSaturatedCount: satCount,
      idSaturationRatio: satCount / cfg.nIdSteps,
    };
  }
}
