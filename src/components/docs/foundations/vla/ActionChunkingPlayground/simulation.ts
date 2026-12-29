/**
 * Deterministic, pure TypeScript, zero-dependency, SSR-safe simulation kernel
 * comparing three 50 Hz (dt = 20 ms) action chunking execution strategies:
 *   1. Naive asynchronous open-loop switching (hard cut at chunk arrival)
 *   2. ACT Temporal Ensembling (Ch.6 §5: w_i = exp(-m * i), i = 0 is oldest)
 *   3. 5-step RTC Guided Inference via a closed-form bimodal Gaussian-mixture
 *      Rectified Flow proxy with exact analytic VJP (Ch.10 §3.2–§3.3 & §4.2)
 *
 * Educational boundary: Runs strictly in the browser with a fixed-seed PRNG
 * and a 1D closed-form bimodal flow-matching pedagogical proxy model. It does
 * NOT run real pi_0.5 weights, learned neural policies, or GPU latency benchmarks.
 */

export type ScenarioId = 'bifurcation' | 'unimodal';

export type MaskMode = 'soft' | 'hard';

export type PresetId =
  | 'steady_rtc'
  | 'high_delay'
  | 'short_horizon_bifurcation'
  | 'deadline_miss'
  | 'unimodal_jitter';

export type FeasibilityReason =
  | 'ok'
  | 's_ge_h'
  | 'd_ge_h'
  | 'd_gt_h_minus_s'
  | 'single_worker_second_cycle_underrun';

export type StepZone = 'normal' | 'committed_prefix' | 'zoh_underrun';

export type WeightZone = 'frozen' | 'soft' | 'free' | 'overflow_pad';

export interface ActionChunkingParams {
  /** Inference delay d in 50 Hz steps (0–15). */
  readonly delayD: number;
  /** Prediction horizon H in 50 Hz steps (8–40). */
  readonly horizonH: number;
  /** Replanning / minimum execution period s in 50 Hz steps (2–24). */
  readonly execHorizonS: number;
  /** Trajectory scenario: bimodal bifurcation vs unimodal drift. */
  readonly scenario: ScenarioId;
  /** RTC mask schedule: soft exponential decay vs hard prefix mask. */
  readonly maskMode: MaskMode;
  /** PiGDM guidance cap beta (default 5, Ch.10 §3.4). */
  readonly guidanceBeta: number;
  /** Temporal Ensembling exponential decay m (default 0.20, Ch.6 §5). */
  readonly teDecayM: number;
  /** Optional deterministic PRNG seed. */
  readonly seed?: number;
}

export interface WeightEntry {
  readonly index: number;
  readonly weight: number;
  readonly cValue: number;
  readonly zone: WeightZone;
}

export interface ChunkRecord {
  readonly id: number;
  readonly tStart: number;
  readonly tAvail: number;
  readonly sEff: number;
  readonly validOverlapSteps: number;
  readonly paddedSteps: number;
  readonly preferredMode: 1 | -1;
  readonly naiveMode: 1 | -1;
  readonly rtcEndMode: 1 | -1;
  readonly rtcMeanProbPlusFinal: number;
  readonly hitUnderrunBeforeAvail: boolean;
}

export interface TrajectoryPoint {
  readonly t: number;
  readonly timeMs: number;
  readonly naiveY: number;
  readonly teY: number;
  readonly rtcY: number;
  readonly naiveAccel: number;
  readonly teAccel: number;
  readonly rtcAccel: number;
  readonly naiveUnderrun: boolean;
  readonly teUnderrun: boolean;
  readonly rtcUnderrun: boolean;
  readonly naiveObstacleHit: boolean;
  readonly teObstacleHit: boolean;
  readonly rtcObstacleHit: boolean;
  readonly isReplacementBoundary: boolean;
  readonly isLaunchBoundary: boolean;
  readonly stepZone: StepZone;
  readonly activeChunkId: number;
  readonly teCandidateCount: number;
}

export interface StrategyMetrics {
  readonly peakAbsAccel: number;
  readonly rmsAccel: number;
  readonly maxSeamJump: number;
  readonly obstacleViolations: number;
  readonly underrunSteps: number;
}

export interface WeightSummary {
  readonly entries: readonly WeightEntry[];
  readonly frozenCount: number;
  readonly softCount: number;
  readonly freeCount: number;
  readonly overflowPadCount: number;
  readonly weightSum: number;
}

export interface SimulationResult {
  readonly params: Required<ActionChunkingParams>;
  readonly dtMs: number;
  readonly totalSteps: number;
  readonly obstacleHalfWidth: number;
  readonly flowStepsN: number;
  readonly feasible: boolean;
  readonly feasibilityReason: FeasibilityReason;
  readonly marginHMinusS: number;
  readonly effectiveStrideS: number;
  readonly effectiveMargin: number;
  readonly freezeRatio: number;
  readonly points: readonly TrajectoryPoint[];
  readonly chunks: readonly ChunkRecord[];
  readonly weights: WeightSummary;
  readonly naiveMetrics: StrategyMetrics;
  readonly teMetrics: StrategyMetrics;
  readonly rtcMetrics: StrategyMetrics;
}

// ---------------------------------------------------------------------------
// Constants aligned with Ch.6 §5 & Ch.10 §1.1, §3.2–§3.4, §4.2
// ---------------------------------------------------------------------------

export const DT_S = 0.02; // 50 Hz
export const DT_MS = 20;
export const TOTAL_STEPS = 80; // 1.60 s total horizon
export const FLOW_STEPS_N = 5; // Ch.10 §3.4 & §5.1: n = 5 denoising steps
export const OBSTACLE_HALF_WIDTH = 0.35; // |y| < 0.35 central obstacle band
export const DEFAULT_SEED = 0x52544331; // "RTC1"

/** Standard deviation of each Gaussian component in the bimodal proxy. */
export const GMM_SIGMA = 0.35;
/** Preferred-mode prior during alternating bifurcation demands. */
const BIFURCATION_PREFERRED_PRIOR = 0.6;

export const PARAM_BOUNDS = {
  delayD: {min: 0, max: 15},
  horizonH: {min: 8, max: 40},
  execHorizonS: {min: 2, max: 24},
  guidanceBeta: {min: 0, max: 12},
  teDecayM: {min: 0.02, max: 0.8},
} as const;

export const PRESET_ORDER: readonly PresetId[] = [
  'steady_rtc',
  'high_delay',
  'short_horizon_bifurcation',
  'deadline_miss',
  'unimodal_jitter',
];

export const DEFAULT_PARAMS: ActionChunkingParams = {
  delayD: 5,
  horizonH: 24,
  execHorizonS: 8,
  scenario: 'bifurcation',
  maskMode: 'soft',
  guidanceBeta: 5,
  teDecayM: 0.2,
  seed: DEFAULT_SEED,
};

export function createPresetParams(preset: PresetId): ActionChunkingParams {
  switch (preset) {
    case 'high_delay':
      return {
        delayD: 12,
        horizonH: 24,
        execHorizonS: 8,
        scenario: 'bifurcation',
        maskMode: 'soft',
        guidanceBeta: 5,
        teDecayM: 0.2,
        seed: DEFAULT_SEED,
      };
    case 'short_horizon_bifurcation':
      return {
        delayD: 2,
        horizonH: 20,
        execHorizonS: 4,
        scenario: 'bifurcation',
        maskMode: 'soft',
        guidanceBeta: 5,
        teDecayM: 0.2,
        seed: DEFAULT_SEED,
      };
    case 'deadline_miss':
      return {
        delayD: 9,
        horizonH: 16,
        execHorizonS: 10,
        scenario: 'bifurcation',
        maskMode: 'soft',
        guidanceBeta: 5,
        teDecayM: 0.2,
        seed: DEFAULT_SEED,
      };
    case 'unimodal_jitter':
      return {
        delayD: 4,
        horizonH: 20,
        execHorizonS: 6,
        scenario: 'unimodal',
        maskMode: 'soft',
        guidanceBeta: 5,
        teDecayM: 0.2,
        seed: DEFAULT_SEED,
      };
    case 'steady_rtc':
    default:
      return {...DEFAULT_PARAMS};
  }
}

// ---------------------------------------------------------------------------
// Deterministic PRNG & pure math helpers
// ---------------------------------------------------------------------------

function clamp(value: number, lo: number, hi: number): number {
  if (!Number.isFinite(value)) return lo;
  return Math.max(lo, Math.min(hi, value));
}

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleStandardNormal(rng: () => number): number {
  // Box-Muller with strict lower bound to avoid log(0).
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function sanitizeParams(input: ActionChunkingParams): Required<ActionChunkingParams> {
  return {
    delayD: Math.round(clamp(input.delayD, PARAM_BOUNDS.delayD.min, PARAM_BOUNDS.delayD.max)),
    horizonH: Math.round(clamp(input.horizonH, PARAM_BOUNDS.horizonH.min, PARAM_BOUNDS.horizonH.max)),
    execHorizonS: Math.round(
      clamp(input.execHorizonS, PARAM_BOUNDS.execHorizonS.min, PARAM_BOUNDS.execHorizonS.max),
    ),
    scenario: input.scenario === 'unimodal' ? 'unimodal' : 'bifurcation',
    maskMode: input.maskMode === 'hard' ? 'hard' : 'soft',
    guidanceBeta: clamp(
      input.guidanceBeta,
      PARAM_BOUNDS.guidanceBeta.min,
      PARAM_BOUNDS.guidanceBeta.max,
    ),
    teDecayM: clamp(input.teDecayM, PARAM_BOUNDS.teDecayM.min, PARAM_BOUNDS.teDecayM.max),
    seed: Number.isFinite(input.seed) ? (input.seed as number) >>> 0 : DEFAULT_SEED,
  };
}

function rightPadToLength(arr: readonly number[], targetLen: number, fallback: number): number[] {
  const out = new Array<number>(targetLen);
  const padVal = arr.length > 0 ? arr[arr.length - 1] : fallback;
  for (let i = 0; i < targetLen; i++) {
    out[i] = i < arr.length ? arr[i] : padVal;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Ch.10 §3.3 Soft / Hard Mask weights
// ---------------------------------------------------------------------------

/**
 * Computes W_i matching Ch.10 §3.3 Eq. (soft masking).
 * When d > H - s, indices in [H - s, min(d, H)) are tagged 'overflow_pad'
 * so the UI explicitly surfaces that frozen steps spill onto right-padded values.
 */
export function computeRtcWeights(
  horizonH: number,
  execHorizonS: number,
  delayD: number,
  maskMode: MaskMode,
): WeightSummary {
  const H = Math.max(1, Math.round(horizonH));
  const s = Math.max(1, Math.round(execHorizonS));
  const d = Math.max(0, Math.round(delayD));
  const overlapEnd = Math.max(0, H - s);

  const entries: WeightEntry[] = new Array(H);
  let frozenCount = 0;
  let softCount = 0;
  let freeCount = 0;
  let overflowPadCount = 0;
  let weightSum = 0;

  for (let i = 0; i < H; i++) {
    let weight = 0;
    let cValue = 0;
    let zone: WeightZone;

    if (i < d) {
      weight = 1;
      cValue = 1;
      if (i < overlapEnd) {
        zone = 'frozen';
        frozenCount += 1;
      } else {
        zone = 'overflow_pad';
        overflowPadCount += 1;
      }
    } else if (maskMode === 'soft' && i < overlapEnd) {
      const denom = overlapEnd - d + 1;
      cValue = (overlapEnd - i) / denom;
      weight = cValue * ((Math.exp(cValue) - 1) / (Math.E - 1));
      zone = 'soft';
      softCount += 1;
    } else {
      weight = 0;
      cValue = 0;
      zone = 'free';
      freeCount += 1;
    }

    weightSum += weight;
    entries[i] = {index: i, weight, cValue, zone};
  }

  return {
    entries,
    frozenCount,
    softCount,
    freeCount,
    overflowPadCount,
    weightSum,
  };
}

// ---------------------------------------------------------------------------
// Ch.10 §3.2 PiGDM gain with explicit tau = 0 guard
// ---------------------------------------------------------------------------

export function computePigdmGain(tau: number, beta: number): number {
  const clampedTau = clamp(tau, 0, 1);
  const clampedBeta = Math.max(0, beta);
  const oneMinusTau = 1 - clampedTau;
  const rTauSq =
    (oneMinusTau * oneMinusTau) / (clampedTau * clampedTau + oneMinusTau * oneMinusTau);
  const denom = clampedTau * rTauSq;
  // At tau = 0, (1 - tau) / (tau * r_tau^2) -> +infinity, so min(beta, +inf) = beta.
  if (denom <= 1e-12) {
    return clampedBeta;
  }
  return Math.min(clampedBeta, oneMinusTau / denom);
}

// ---------------------------------------------------------------------------
// Closed-form bimodal Gaussian-Mixture Rectified Flow + Exact Analytic VJP
// ---------------------------------------------------------------------------

export interface GmmFlowEval {
  /** Posterior mean m_hat(x, tau) = E[A^1 | x_tau = x] = A^1_hat. */
  readonly mHat: number[];
  /** Marginal Rectified Flow velocity v(x, tau) = (m_hat - x) / (1 - tau). */
  readonly velocity: number[];
  /** Posterior responsibility P(mode = + | x_tau = x). */
  readonly probPlus: number;
  /** Exact Jacobian-vector product u^T (d m_hat / d x). */
  readonly vjp: number[];
}

/**
 * Evaluates the exact posterior mean, marginal velocity, and analytic VJP for:
 *   A^1 ~ pi_+ N(mu_+, sigma^2 I) + pi_- N(mu_-, sigma^2 I)
 *   A^0 ~ N(0, I),   x = (1 - tau) A^0 + tau A^1.
 *
 * Notice s_tau^2 = (1 - tau)^2 + tau^2 sigma^2 > 0 for all tau in [0, 1].
 */
export function evaluateGmmFlowAndVjp(params: {
  readonly x: readonly number[];
  readonly tau: number;
  readonly muPlus: readonly number[];
  readonly muMinus: readonly number[];
  readonly probPriorPlus: number;
  readonly sigma: number;
  readonly residualWeightedU: readonly number[];
}): GmmFlowEval {
  const {x, muPlus, muMinus, residualWeightedU} = params;
  const H = x.length;
  const tau = clamp(params.tau, 0, 1);
  const oneMinusTau = 1 - tau;
  const sigma = Math.max(1e-3, params.sigma);
  const sigmaSq = sigma * sigma;
  const sTauSq = oneMinusTau * oneMinusTau + tau * tau * sigmaSq;
  const alphaTau = (tau * sigmaSq) / sTauSq;
  const gammaTau = (oneMinusTau * oneMinusTau) / sTauSq;

  const priorPlus = clamp(params.probPriorPlus, 0, 1);
  let probPlus: number;

  if (priorPlus >= 1 - 1e-12) {
    probPlus = 1;
  } else if (priorPlus <= 1e-12) {
    probPlus = 0;
  } else {
    let distPlusSq = 0;
    let distMinusSq = 0;
    for (let i = 0; i < H; i++) {
      const dp = x[i] - tau * muPlus[i];
      const dm = x[i] - tau * muMinus[i];
      distPlusSq += dp * dp;
      distMinusSq += dm * dm;
    }
    const logPlus = Math.log(priorPlus) - distPlusSq / (2 * sTauSq);
    const logMinus = Math.log(1 - priorPlus) - distMinusSq / (2 * sTauSq);
    const diff = logMinus - logPlus;
    if (diff > 60) {
      probPlus = 0;
    } else if (diff < -60) {
      probPlus = 1;
    } else {
      probPlus = 1 / (1 + Math.exp(diff));
    }
  }
  const probMinus = 1 - probPlus;

  const mHat = new Array<number>(H);
  const velocity = new Array<number>(H);
  let dotDeltaMuU = 0;

  for (let i = 0; i < H; i++) {
    const muBar = probPlus * muPlus[i] + probMinus * muMinus[i];
    const m = alphaTau * x[i] + gammaTau * muBar;
    mHat[i] = m;
    velocity[i] = oneMinusTau <= 1e-12 ? 0 : (m - x[i]) / oneMinusTau;
    dotDeltaMuU += (muPlus[i] - muMinus[i]) * residualWeightedU[i];
  }

  // Exact symmetric Jacobian: d(m_hat)/dx = alpha_tau I + (tau * gamma_tau / s_tau^2) * p+ p- * dmu dmu^T
  const rankOneCoeff = ((tau * gammaTau) / sTauSq) * probPlus * probMinus * dotDeltaMuU;
  const vjp = new Array<number>(H);
  for (let i = 0; i < H; i++) {
    vjp[i] = alphaTau * residualWeightedU[i] + rankOneCoeff * (muPlus[i] - muMinus[i]);
  }

  return {mHat, velocity, probPlus, vjp};
}

/**
 * 5-step Guided Inference matching Ch.10 §4.2 `GuidedInference`.
 */
function runGuidedInference(params: {
  readonly aPrevPadded: readonly number[];
  readonly weights: readonly number[];
  readonly muPlus: readonly number[];
  readonly muMinus: readonly number[];
  readonly probPriorPlus: number;
  readonly sigma: number;
  readonly beta: number;
  readonly a0Noise: readonly number[];
  readonly flowStepsN: number;
}): {readonly actionChunk: number[]; readonly finalProbPlus: number} {
  const {
    aPrevPadded,
    weights,
    muPlus,
    muMinus,
    probPriorPlus,
    sigma,
    beta,
    a0Noise,
    flowStepsN,
  } = params;
  const H = muPlus.length;
  const dtTau = 1 / flowStepsN;
  const x = a0Noise.slice(0, H);
  const residualU = new Array<number>(H);
  let lastProbPlus = probPriorPlus;

  for (let step = 0; step < flowStepsN; step++) {
    const tau = step * dtTau;
    // Pass 1: evaluate m_hat(x, tau) = A^1_hat with zero residual to build u = diag(W)(Y - m_hat).
    for (let i = 0; i < H; i++) residualU[i] = 0;
    const baseEval = evaluateGmmFlowAndVjp({
      x,
      tau,
      muPlus,
      muMinus,
      probPriorPlus,
      sigma,
      residualWeightedU: residualU,
    });
    for (let i = 0; i < H; i++) {
      residualU[i] = weights[i] * (aPrevPadded[i] - baseEval.mHat[i]);
    }
    // Pass 2: exact analytic VJP g = u^T d(m_hat)/dx.
    const guidedEval = evaluateGmmFlowAndVjp({
      x,
      tau,
      muPlus,
      muMinus,
      probPriorPlus,
      sigma,
      residualWeightedU: residualU,
    });
    lastProbPlus = guidedEval.probPlus;
    const gain = computePigdmGain(tau, beta);
    for (let i = 0; i < H; i++) {
      x[i] = x[i] + dtTau * (guidedEval.velocity[i] + gain * guidedEval.vjp[i]);
    }
  }

  return {actionChunk: x, finalProbPlus: lastProbPlus};
}

// ---------------------------------------------------------------------------
// Scenario mode generators
// ---------------------------------------------------------------------------

function buildBifurcationModePoint(globalT: number, sign: 1 | -1): number {
  const wave = 0.78 + 0.14 * Math.sin((2 * Math.PI * globalT) / 48) + 0.04 * Math.cos((2 * Math.PI * globalT) / 24);
  return sign * wave;
}

function buildUnimodalPoint(globalT: number): number {
  return 0.44 * Math.sin((2 * Math.PI * globalT) / 56) + 0.14 * Math.cos((2 * Math.PI * globalT) / 28);
}

function buildModeCurves(
  tStart: number,
  horizonH: number,
  scenario: ScenarioId,
  unimodalBias: number,
): {readonly muPlus: number[]; readonly muMinus: number[]} {
  const muPlus = new Array<number>(horizonH);
  const muMinus = new Array<number>(horizonH);
  for (let i = 0; i < horizonH; i++) {
    const gt = tStart + i;
    if (scenario === 'bifurcation') {
      muPlus[i] = buildBifurcationModePoint(gt, 1);
      muMinus[i] = buildBifurcationModePoint(gt, -1);
    } else {
      const base = buildUnimodalPoint(gt) + unimodalBias;
      muPlus[i] = base;
      muMinus[i] = base;
    }
  }
  return {muPlus, muMinus};
}

// ---------------------------------------------------------------------------
// Discrete second-difference acceleration & summary metrics
// ---------------------------------------------------------------------------

function computeSecondDiff(series: readonly number[]): number[] {
  const n = series.length;
  const accel = new Array<number>(n).fill(0);
  for (let t = 1; t < n - 1; t++) {
    accel[t] = series[t + 1] - 2 * series[t] + series[t - 1];
  }
  return accel;
}

function summarizeStrategy(params: {
  readonly ys: readonly number[];
  readonly accels: readonly number[];
  readonly underrunFlags: readonly boolean[];
  readonly obstacleHits: readonly boolean[];
  readonly replacementTimes: ReadonlySet<number>;
}): StrategyMetrics {
  const {ys, accels, underrunFlags, obstacleHits, replacementTimes} = params;
  let peakAbsAccel = 0;
  let sumSqAccel = 0;
  let maxSeamJump = 0;
  let obstacleViolations = 0;
  let underrunSteps = 0;

  for (let t = 0; t < ys.length; t++) {
    const absA = Math.abs(accels[t]);
    if (absA > peakAbsAccel) peakAbsAccel = absA;
    sumSqAccel += accels[t] * accels[t];
    if (t > 0 && replacementTimes.has(t)) {
      const jump = Math.abs(ys[t] - ys[t - 1]);
      if (jump > maxSeamJump) maxSeamJump = jump;
    }
    if (obstacleHits[t]) obstacleViolations += 1;
    if (underrunFlags[t]) underrunSteps += 1;
  }

  return {
    peakAbsAccel,
    rmsAccel: ys.length > 0 ? Math.sqrt(sumSqAccel / ys.length) : 0,
    maxSeamJump,
    obstacleViolations,
    underrunSteps,
  };
}

// ---------------------------------------------------------------------------
// Feasibility classification matching Ch.10 §1.1 & §4.3
// ---------------------------------------------------------------------------

function assessFeasibility(
  horizonH: number,
  execHorizonS: number,
  delayD: number,
): {
  readonly feasible: boolean;
  readonly reason: FeasibilityReason;
  readonly marginHMinusS: number;
  readonly effectiveStrideS: number;
  readonly effectiveMargin: number;
} {
  const marginHMinusS = horizonH - execHorizonS;
  const effectiveStrideS = Math.max(execHorizonS, delayD);
  const effectiveMargin = horizonH - effectiveStrideS;

  if (execHorizonS >= horizonH) {
    return {
      feasible: false,
      reason: 's_ge_h',
      marginHMinusS,
      effectiveStrideS,
      effectiveMargin,
    };
  }
  if (delayD >= horizonH) {
    return {
      feasible: false,
      reason: 'd_ge_h',
      marginHMinusS,
      effectiveStrideS,
      effectiveMargin,
    };
  }
  if (delayD > marginHMinusS) {
    return {
      feasible: false,
      reason: 'd_gt_h_minus_s',
      marginHMinusS,
      effectiveStrideS,
      effectiveMargin,
    };
  }
  // In single-worker InferenceLoop (Ch.10 §4.2–§4.3), when d > s the effective
  // execution stride becomes max(s, d) = d, so chunk 2 requires d <= H - d (2d <= H).
  if (delayD > execHorizonS && 2 * delayD > horizonH) {
    return {
      feasible: false,
      reason: 'single_worker_second_cycle_underrun',
      marginHMinusS,
      effectiveStrideS,
      effectiveMargin,
    };
  }
  return {
    feasible: true,
    reason: 'ok',
    marginHMinusS,
    effectiveStrideS,
    effectiveMargin,
  };
}

// ---------------------------------------------------------------------------
// Main deterministic 50 Hz simulation
// ---------------------------------------------------------------------------

interface ScheduledChunk {
  readonly id: number;
  readonly tStart: number;
  readonly tAvail: number;
  readonly sEff: number;
  readonly naiveActions: number[];
  readonly rtcActions: number[];
  readonly preferredMode: 1 | -1;
  readonly naiveMode: 1 | -1;
  readonly rtcEndMode: 1 | -1;
  readonly rtcMeanProbPlusFinal: number;
  readonly validOverlapSteps: number;
  readonly paddedSteps: number;
  hitUnderrunBeforeAvail: boolean;
}

export function runActionChunkingSimulation(
  input: ActionChunkingParams,
): SimulationResult {
  const params = sanitizeParams(input);
  const {horizonH: H, execHorizonS: s, delayD: d, scenario, maskMode, guidanceBeta, teDecayM, seed} =
    params;

  const rng = createRng(seed);
  const feas = assessFeasibility(H, s, d);
  // Display steady-state W_i weights using s_eff = max(s, d) so the chart matches k >= 2 chunks.
  const weightsSummary = computeRtcWeights(H, feas.effectiveStrideS, d, maskMode);
  const weightVector = weightsSummary.entries.map(e => e.weight);

  // Initial chunk 0 (warm-started at t = 0 on upper mode for bifurcation)
  const initBias = scenario === 'unimodal' ? 0.08 : 0;
  const initCurves = buildModeCurves(0, H, scenario, initBias);
  const initChunkActions = initCurves.muPlus.slice();

  const chunk0: ScheduledChunk = {
    id: 0,
    tStart: 0,
    tAvail: 0,
    sEff: 0,
    naiveActions: initChunkActions.slice(),
    rtcActions: initChunkActions.slice(),
    preferredMode: 1,
    naiveMode: 1,
    rtcEndMode: 1,
    rtcMeanProbPlusFinal: 1,
    validOverlapSteps: H,
    paddedSteps: 0,
    hitUnderrunBeforeAvail: false,
  };

  const allChunks: ScheduledChunk[] = [chunk0];
  let naiveActive = chunk0;
  let rtcActive = chunk0;
  let activeAnchor = 0;
  let tLocal = 0;
  let nextChunkId = 1;
  let inFlight: ScheduledChunk | null = null;

  const naiveY = new Array<number>(TOTAL_STEPS);
  const teY = new Array<number>(TOTAL_STEPS);
  const rtcY = new Array<number>(TOTAL_STEPS);
  const naiveUnderrun = new Array<boolean>(TOTAL_STEPS).fill(false);
  const teUnderrun = new Array<boolean>(TOTAL_STEPS).fill(false);
  const rtcUnderrun = new Array<boolean>(TOTAL_STEPS).fill(false);
  const stepZones = new Array<StepZone>(TOTAL_STEPS).fill('normal');
  const activeChunkIds = new Array<number>(TOTAL_STEPS).fill(0);
  const teCandidateCounts = new Array<number>(TOTAL_STEPS).fill(0);
  const replacementTimes = new Set<number>();
  const launchTimes = new Set<number>();

  let lastNaiveY = initChunkActions[0] ?? 0;
  let lastRtcY = initChunkActions[0] ?? 0;
  let lastTeY = initChunkActions[0] ?? 0;

  // Helper to synthesize chunk k conditioned on A_prev = rtcActive.rtcActions[sEff:]
  const launchChunk = (tNow: number, sEff: number): ScheduledChunk => {
    const k = nextChunkId++;
    const rawRemaining = rtcActive.rtcActions.slice(Math.min(sEff, H));
    const validOverlapSteps = rawRemaining.length;
    const paddedSteps = Math.max(0, H - validOverlapSteps);
    const aPrevPadded = rightPadToLength(rawRemaining, H, lastRtcY);

    // Deterministic mode demand flips every chunk in bifurcation to expose
    // unguided hard-switch jumps, TE obstacle averaging, and RTC mode consistency.
    const preferredMode: 1 | -1 =
      scenario === 'bifurcation' ? (k % 2 === 1 ? -1 : 1) : 1;
    const unimodalBias =
      scenario === 'unimodal'
        ? (k % 2 === 1 ? -0.15 : 0.15) + 0.05 * sampleStandardNormal(rng)
        : 0;
    const {muPlus, muMinus} = buildModeCurves(tNow, H, scenario, unimodalBias);

    // Shared smooth initial latent noise (correlated across horizon steps so
    // finite 5-step Euler output reflects smooth chunk trajectories rather than
    // synthetic white-noise spikes; remains deterministic from the fixed seed).
    const zBase = sampleStandardNormal(rng);
    const zSlope = sampleStandardNormal(rng);
    const a0Noise = new Array<number>(H);
    for (let i = 0; i < H; i++) {
      const u = H > 1 ? (2 * i) / (H - 1) - 1 : 0;
      const shift = scenario === 'bifurcation' ? preferredMode * 0.21 : 0;
      const jitter = 0.05 * sampleStandardNormal(rng);
      a0Noise[i] = shift + 0.08 * zBase + 0.04 * zSlope * u + jitter;
    }

    // Naive async unguided sample (follows preferred mode + tiny execution noise)
    const naiveNoise = 0.025 * sampleStandardNormal(rng);
    const naiveActions = new Array<number>(H);
    for (let i = 0; i < H; i++) {
      naiveActions[i] =
        scenario === 'bifurcation'
          ? (preferredMode === 1 ? muPlus[i] : muMinus[i]) + naiveNoise
          : muPlus[i] + 0.02 * sampleStandardNormal(rng);
    }

    // 5-step RTC Guided Inference on exact bimodal GMM (or unimodal Gaussian)
    const probPriorPlus =
      scenario === 'bifurcation'
        ? preferredMode === 1
          ? BIFURCATION_PREFERRED_PRIOR
          : 1 - BIFURCATION_PREFERRED_PRIOR
        : 1;

    // Chunk weights use this chunk's actual stride sEff (k = 1 uses configured s;
    // when d > s, steady-state k >= 2 uses s_eff = max(s, d) = d, matching result.weights and Ch.10 §4.2).
    const chunkWeights =
      sEff === feas.effectiveStrideS
        ? weightVector
        : computeRtcWeights(H, sEff, d, maskMode).entries.map(e => e.weight);

    const guided = runGuidedInference({
      aPrevPadded,
      weights: chunkWeights,
      muPlus,
      muMinus,
      probPriorPlus,
      sigma: GMM_SIGMA,
      beta: guidanceBeta,
      a0Noise,
      flowStepsN: FLOW_STEPS_N,
    });

    const tailVal = guided.actionChunk[H - 1] ?? 0;
    const rtcEndMode: 1 | -1 = tailVal >= 0 ? 1 : -1;

    return {
      id: k,
      tStart: tNow,
      tAvail: tNow + d,
      sEff,
      naiveActions,
      rtcActions: guided.actionChunk,
      preferredMode,
      naiveMode: preferredMode,
      rtcEndMode,
      rtcMeanProbPlusFinal: guided.finalProbPlus,
      validOverlapSteps,
      paddedSteps,
      hitUnderrunBeforeAvail: false,
    };
  };

  for (let t = 0; t < TOTAL_STEPS; t++) {
    // 1) Atomic replacement when in-flight chunk arrives (Ch.10 §4.2)
    if (inFlight !== null && t >= inFlight.tAvail) {
      naiveActive = inFlight;
      rtcActive = inFlight;
      activeAnchor = inFlight.tStart;
      tLocal = t - activeAnchor;
      replacementTimes.add(t);
      inFlight = null;
    }

    // 2) Launch next chunk when consumed steps tLocal >= s and worker is idle
    if (inFlight === null && t > 0 && tLocal >= s) {
      launchTimes.add(t);
      const job = launchChunk(t, tLocal);
      allChunks.push(job);
      if (d === 0) {
        naiveActive = job;
        rtcActive = job;
        activeAnchor = job.tStart;
        tLocal = 0;
        replacementTimes.add(t);
      } else {
        inFlight = job;
      }
    }

    // 3) Naive & RTC execution at step t with explicit underrun / ZOH tracking
    const isInFlightWindow = inFlight !== null;
    if (tLocal >= 0 && tLocal < H) {
      naiveY[t] = naiveActive.naiveActions[tLocal];
      rtcY[t] = rtcActive.rtcActions[tLocal];
      lastNaiveY = naiveY[t];
      lastRtcY = rtcY[t];
      stepZones[t] = isInFlightWindow ? 'committed_prefix' : 'normal';
    } else {
      // Explicit zero-order hold (never silently clamp past H - 1).
      naiveY[t] = lastNaiveY;
      rtcY[t] = lastRtcY;
      naiveUnderrun[t] = true;
      rtcUnderrun[t] = true;
      stepZones[t] = 'zoh_underrun';
      if (inFlight !== null) {
        inFlight.hitUnderrunBeforeAvail = true;
      }
    }
    activeChunkIds[t] = rtcActive.id;

    // 4) ACT Temporal Ensembling (Ch.6 §5): strictly causal (tAvail <= t),
    //    ordered oldest-first so i = 0 corresponds to the oldest prediction.
    let num = 0;
    let den = 0;
    let candIdx = 0;
    for (let c = 0; c < allChunks.length; c++) {
      const ch = allChunks[c];
      if (ch.tAvail > t) continue;
      const idx = t - ch.tStart;
      if (idx < 0 || idx >= H) continue;
      const wi = Math.exp(-teDecayM * candIdx);
      num += wi * ch.naiveActions[idx];
      den += wi;
      candIdx += 1;
    }
    teCandidateCounts[t] = candIdx;
    if (candIdx > 0 && den > 0) {
      teY[t] = num / den;
      lastTeY = teY[t];
    } else {
      teY[t] = lastTeY;
      teUnderrun[t] = true;
    }

    tLocal += 1;
  }

  // Discrete second-difference accelerations
  const naiveAccels = computeSecondDiff(naiveY);
  const teAccels = computeSecondDiff(teY);
  const rtcAccels = computeSecondDiff(rtcY);

  const checkObstacle = (y: number) =>
    scenario === 'bifurcation' && Math.abs(y) < OBSTACLE_HALF_WIDTH;

  const naiveObsHits = naiveY.map(checkObstacle);
  const teObsHits = teY.map(checkObstacle);
  const rtcObsHits = rtcY.map(checkObstacle);

  const points: TrajectoryPoint[] = new Array(TOTAL_STEPS);
  for (let t = 0; t < TOTAL_STEPS; t++) {
    points[t] = {
      t,
      timeMs: t * DT_MS,
      naiveY: naiveY[t],
      teY: teY[t],
      rtcY: rtcY[t],
      naiveAccel: naiveAccels[t],
      teAccel: teAccels[t],
      rtcAccel: rtcAccels[t],
      naiveUnderrun: naiveUnderrun[t],
      teUnderrun: teUnderrun[t],
      rtcUnderrun: rtcUnderrun[t],
      naiveObstacleHit: naiveObsHits[t],
      teObstacleHit: teObsHits[t],
      rtcObstacleHit: rtcObsHits[t],
      isReplacementBoundary: replacementTimes.has(t),
      isLaunchBoundary: launchTimes.has(t),
      stepZone: stepZones[t],
      activeChunkId: activeChunkIds[t],
      teCandidateCount: teCandidateCounts[t],
    };
  }

  const chunkRecords: ChunkRecord[] = allChunks.map(ch => ({
    id: ch.id,
    tStart: ch.tStart,
    tAvail: ch.tAvail,
    sEff: ch.sEff,
    validOverlapSteps: ch.validOverlapSteps,
    paddedSteps: ch.paddedSteps,
    preferredMode: ch.preferredMode,
    naiveMode: ch.naiveMode,
    rtcEndMode: ch.rtcEndMode,
    rtcMeanProbPlusFinal: ch.rtcMeanProbPlusFinal,
    hitUnderrunBeforeAvail: ch.hitUnderrunBeforeAvail,
  }));

  return {
    params,
    dtMs: DT_MS,
    totalSteps: TOTAL_STEPS,
    obstacleHalfWidth: OBSTACLE_HALF_WIDTH,
    flowStepsN: FLOW_STEPS_N,
    feasible: feas.feasible,
    feasibilityReason: feas.reason,
    marginHMinusS: feas.marginHMinusS,
    effectiveStrideS: feas.effectiveStrideS,
    effectiveMargin: feas.effectiveMargin,
    freezeRatio: d / H,
    points,
    chunks: chunkRecords,
    weights: weightsSummary,
    naiveMetrics: summarizeStrategy({
      ys: naiveY,
      accels: naiveAccels,
      underrunFlags: naiveUnderrun,
      obstacleHits: naiveObsHits,
      replacementTimes,
    }),
    teMetrics: summarizeStrategy({
      ys: teY,
      accels: teAccels,
      underrunFlags: teUnderrun,
      obstacleHits: teObsHits,
      replacementTimes,
    }),
    rtcMetrics: summarizeStrategy({
      ys: rtcY,
      accels: rtcAccels,
      underrunFlags: rtcUnderrun,
      obstacleHits: rtcObsHits,
      replacementTimes,
    }),
  };
}
