/**
 * Pure TypeScript 1:1 mirror of codes/practices/robot-arm/safety-envelope-sandbox/
 * (models.py, simulator.py, and run_sandbox.py).
 *
 * EDUCATIONAL DISCLAIMER
 * ----------------------
 * Zero external dependencies. Implements first-order analytical models for
 * collaborative robot safety intuition (SSM, two-body spring-mass PFL impact,
 * reflected rotational inertia, braking deceleration envelope monitoring, and
 * un-braked gravity drop kinematics).
 * - DOES NOT contain, reproduce, or fabricate copyrighted ISO/TS 15066 Annex A
 *   (or ISO 10218-2:2025) 29-body-region force/pressure limit tables.
 * - All numeric budgets (100.0 N, 250.0 kPa, 20 cm^2 / 2 cm^2, etc.) are
 *   explicitly labeled synthetic teaching example parameters.
 * - CANNOT replace certified safety PLCs, hardware STO/SS1 circuits,
 *   biomechanical dynamometer measurements, or formal ISO risk assessment.
 */

export const TEACHING_DISCLAIMER =
  'Educational teaching sandbox only: does NOT reproduce ISO/TS 15066 Annex A ' +
  'limit tables and CANNOT replace certified safety PLCs, biomechanical ' +
  'dynamometer measurements, or formal ISO compliance assessment.';

export const STATE_ARMED = 'ARMED';
export const STATE_SAFE_IDLE = 'SAFE_IDLE';
export const STATE_ESTOP_LATCHED = 'ESTOP_LATCHED';

export type SafetyState =
  | typeof STATE_ARMED
  | typeof STATE_SAFE_IDLE
  | typeof STATE_ESTOP_LATCHED;

export type LimitingFactor = 'force' | 'pressure' | 'tie';

export const EXPERIMENT_NAMES = [
  'nominal_cruise',
  'overspeed_collision',
  'clamping_vs_transient',
  'stale_frame_margin',
  'estop_braking',
  'decel_fault',
  'sensitivity',
] as const;

export type ExperimentName = (typeof EXPERIMENT_NAMES)[number];

export interface FiniteNumberOptions {
  readonly minValue?: number;
  readonly strictMin?: number;
  readonly allowPosInf?: boolean;
}

/** Validate that value is a real finite number (excluding boolean, NaN, and invalid Inf). */
export function requireFiniteNumber(
  value: unknown,
  name: string,
  options: FiniteNumberOptions = {},
): number {
  if (typeof value !== 'number') {
    throw new Error(`${name} must be a real number, got ${typeof value}`);
  }
  const out = value;
  if (Number.isNaN(out)) {
    throw new Error(`${name} must not be NaN`);
  }
  if (!Number.isFinite(out) && !(options.allowPosInf && out > 0.0)) {
    throw new Error(`${name} must be finite, got ${String(out)}`);
  }
  if (options.strictMin !== undefined && !(out > options.strictMin)) {
    throw new Error(`${name} must be > ${options.strictMin}, got ${String(out)}`);
  }
  if (options.minValue !== undefined && !(out >= options.minValue)) {
    throw new Error(`${name} must be >= ${options.minValue}, got ${String(out)}`);
  }
  return out;
}

function isClose(a: number, b: number, relTol = 1e-12, absTol = 1e-15): boolean {
  return Math.abs(a - b) <= Math.max(relTol * Math.max(Math.abs(a), Math.abs(b)), absTol);
}

function round6(value: number): number {
  // Match Python round(x, 6) cleanly for simulation timestamps (multiples of 0.01 s).
  return Math.round(value * 1_000_000) / 1_000_000;
}

// ============================================================================
// models.py 1:1 mirror
// ============================================================================

/** Two-body reduced mass mu (kg); degenerates to mRK g when mHKg === +Infinity (clamping). */
export function reducedMass(mRKg: number, mHKg: number): number {
  const mR = requireFiniteNumber(mRKg, 'm_r_kg', {strictMin: 0.0});
  const mH = requireFiniteNumber(mHKg, 'm_h_kg', {strictMin: 0.0, allowPosInf: true});
  if (!Number.isFinite(mH)) {
    return mR;
  }
  return (mR * mH) / (mR + mH);
}

/** Series effective contact stiffness k (N/m); 1/k = 1/k_h + 1/k_r. */
export function seriesStiffness(kHNPerM: number, kRNPerM: number): number {
  const kH = requireFiniteNumber(kHNPerM, 'k_h_n_per_m', {strictMin: 0.0});
  const kR = requireFiniteNumber(kRNPerM, 'k_r_n_per_m', {strictMin: 0.0, allowPosInf: true});
  if (!Number.isFinite(kR)) {
    return kH;
  }
  return (kH * kR) / (kH + kR);
}

/** Joint-space reflected rotor inertia J_ref = N^2 * J_m (kg*m^2). */
export function reflectedInertia(jMotorKgM2: number, gearRatio: number): number {
  const jM = requireFiniteNumber(jMotorKgM2, 'j_motor_kg_m2', {minValue: 0.0});
  const n = requireFiniteNumber(gearRatio, 'gear_ratio', {strictMin: 0.0});
  return n * n * jM;
}

export interface RotationalMassResult {
  readonly jLinkKgM2: number;
  readonly jMotorKgM2: number;
  readonly gearRatio: number;
  readonly leverArmM: number;
  readonly jRefKgM2: number;
  readonly effectiveMassKg: number;
}

export interface RotationalMassDict {
  readonly j_link_kg_m2: number;
  readonly j_motor_kg_m2: number;
  readonly gear_ratio: number;
  readonly lever_arm_m: number;
  readonly j_ref_kg_m2: number;
  readonly effective_mass_kg: number;
}

export function rotationalMassToDict(r: RotationalMassResult): RotationalMassDict {
  return {
    j_link_kg_m2: r.jLinkKgM2,
    j_motor_kg_m2: r.jMotorKgM2,
    gear_ratio: r.gearRatio,
    lever_arm_m: r.leverArmM,
    j_ref_kg_m2: r.jRefKgM2,
    effective_mass_kg: r.effectiveMassKg,
  };
}

/** First-order rotational effective mass m_R_rot = (J_link + N^2 * J_m) / r^2. */
export function effectiveRotationalMass(
  jLinkKgM2: number,
  jMotorKgM2: number,
  gearRatio: number,
  leverArmM: number,
): RotationalMassResult {
  const jLink = requireFiniteNumber(jLinkKgM2, 'j_link_kg_m2', {minValue: 0.0});
  const jM = requireFiniteNumber(jMotorKgM2, 'j_motor_kg_m2', {minValue: 0.0});
  const n = requireFiniteNumber(gearRatio, 'gear_ratio', {strictMin: 0.0});
  const r = requireFiniteNumber(leverArmM, 'lever_arm_m', {strictMin: 0.0});
  const jRef = reflectedInertia(jM, n);
  const mEff = (jLink + jRef) / (r * r);
  return {
    jLinkKgM2: jLink,
    jMotorKgM2: jM,
    gearRatio: n,
    leverArmM: r,
    jRefKgM2: jRef,
    effectiveMassKg: mEff,
  };
}

export interface ImpactResult {
  readonly mRKg: number;
  readonly mHKg: number;
  readonly isClamping: boolean;
  readonly reducedMassKg: number;
  readonly kEffNPerM: number;
  readonly vRelMps: number;
  readonly effectiveAreaM2: number;
  readonly kineticEnergyJ: number;
  readonly peakForceN: number;
  readonly peakPressurePa: number;
  readonly forceLimitN: number;
  readonly pressureLimitPa: number;
  readonly maxSpeedForceMps: number;
  readonly maxSpeedPressureMps: number;
  readonly maxAllowedRelSpeedMps: number;
  readonly forceExceeded: boolean;
  readonly pressureExceeded: boolean;
  readonly limitingFactor: LimitingFactor;
  readonly safe: boolean;
}

export interface ImpactDict {
  readonly m_r_kg: number;
  readonly m_h_kg: number | null;
  readonly is_clamping: boolean;
  readonly reduced_mass_kg: number;
  readonly k_eff_n_per_m: number;
  readonly v_rel_mps: number;
  readonly effective_area_m2: number;
  readonly kinetic_energy_j: number;
  readonly peak_force_n: number;
  readonly peak_pressure_pa: number;
  readonly force_limit_n: number;
  readonly pressure_limit_pa: number;
  readonly max_speed_force_mps: number;
  readonly max_speed_pressure_mps: number;
  readonly max_allowed_rel_speed_mps: number;
  readonly force_exceeded: boolean;
  readonly pressure_exceeded: boolean;
  readonly limiting_factor: LimitingFactor;
  readonly safe: boolean;
}

export function impactResultToDict(r: ImpactResult): ImpactDict {
  return {
    m_r_kg: r.mRKg,
    m_h_kg: Number.isFinite(r.mHKg) ? r.mHKg : null,
    is_clamping: r.isClamping,
    reduced_mass_kg: r.reducedMassKg,
    k_eff_n_per_m: r.kEffNPerM,
    v_rel_mps: r.vRelMps,
    effective_area_m2: r.effectiveAreaM2,
    kinetic_energy_j: r.kineticEnergyJ,
    peak_force_n: r.peakForceN,
    peak_pressure_pa: r.peakPressurePa,
    force_limit_n: r.forceLimitN,
    pressure_limit_pa: r.pressureLimitPa,
    max_speed_force_mps: r.maxSpeedForceMps,
    max_speed_pressure_mps: r.maxSpeedPressureMps,
    max_allowed_rel_speed_mps: r.maxAllowedRelSpeedMps,
    force_exceeded: r.forceExceeded,
    pressure_exceeded: r.pressureExceeded,
    limiting_factor: r.limitingFactor,
    safe: r.safe,
  };
}

/**
 * Evaluate two-body collision metrics against caller-supplied synthetic teaching limits:
 *   E_k = 0.5 * mu * v_rel^2
 *   F_max = v_rel * sqrt(mu * k)
 *   p_max = F_max / A_eff
 *   v_rel,max = min(F_limit, p_limit * A_eff) / sqrt(mu * k)
 */
export function evaluateImpact(
  mRKg: number,
  mHKg: number,
  kEffNPerM: number,
  vRelMps: number,
  forceLimitN: number,
  pressureLimitPa: number,
  effectiveAreaM2: number,
): ImpactResult {
  const mR = requireFiniteNumber(mRKg, 'm_r_kg', {strictMin: 0.0});
  const mH = requireFiniteNumber(mHKg, 'm_h_kg', {strictMin: 0.0, allowPosInf: true});
  const kEff = requireFiniteNumber(kEffNPerM, 'k_eff_n_per_m', {strictMin: 0.0});
  const vRel = requireFiniteNumber(vRelMps, 'v_rel_mps', {minValue: 0.0});
  const fLimit = requireFiniteNumber(forceLimitN, 'force_limit_n', {strictMin: 0.0});
  const pLimit = requireFiniteNumber(pressureLimitPa, 'pressure_limit_pa', {strictMin: 0.0});
  const area = requireFiniteNumber(effectiveAreaM2, 'effective_area_m2', {strictMin: 0.0});

  const mu = reducedMass(mR, mH);
  const sqrtMuK = Math.sqrt(mu * kEff);
  const eK = 0.5 * mu * vRel * vRel;
  const fMax = vRel * sqrtMuK;
  const pMax = fMax / area;
  const vMaxForce = fLimit / sqrtMuK;
  const vMaxPressure = (pLimit * area) / sqrtMuK;
  const vMaxAllowed = Math.min(vMaxForce, vMaxPressure);

  let limiting: LimitingFactor;
  if (isClose(vMaxForce, vMaxPressure, 1e-12, 1e-15)) {
    limiting = 'tie';
  } else if (vMaxPressure < vMaxForce) {
    limiting = 'pressure';
  } else {
    limiting = 'force';
  }

  const forceExceeded = fMax > fLimit;
  const pressureExceeded = pMax > pLimit;
  return {
    mRKg: mR,
    mHKg: mH,
    isClamping: !Number.isFinite(mH),
    reducedMassKg: mu,
    kEffNPerM: kEff,
    vRelMps: vRel,
    effectiveAreaM2: area,
    kineticEnergyJ: eK,
    peakForceN: fMax,
    peakPressurePa: pMax,
    forceLimitN: fLimit,
    pressureLimitPa: pLimit,
    maxSpeedForceMps: vMaxForce,
    maxSpeedPressureMps: vMaxPressure,
    maxAllowedRelSpeedMps: vMaxAllowed,
    forceExceeded,
    pressureExceeded,
    limitingFactor: limiting,
    safe: !forceExceeded && !pressureExceeded,
  };
}

export interface SSMParams {
  readonly vHumanMps: number;
  readonly tReactionS: number;
  readonly aDecMps2: number;
  readonly intrusionCM: number;
  readonly zDM: number;
  readonly zRM: number;
  readonly maxFrameAgeS: number;
}

export const DEFAULT_SSM_PARAMS: SSMParams = {
  vHumanMps: 1.6,
  tReactionS: 0.1,
  aDecMps2: 5.0,
  intrusionCM: 0.0,
  zDM: 0.05,
  zRM: 0.02,
  maxFrameAgeS: 0.25,
};

function validateSSMParams(params: SSMParams): SSMParams {
  return {
    vHumanMps: requireFiniteNumber(params.vHumanMps, 'v_human_mps', {minValue: 0.0}),
    tReactionS: requireFiniteNumber(params.tReactionS, 't_reaction_s', {minValue: 0.0}),
    aDecMps2: requireFiniteNumber(params.aDecMps2, 'a_dec_mps2', {strictMin: 0.0}),
    intrusionCM: requireFiniteNumber(params.intrusionCM, 'intrusion_c_m', {minValue: 0.0}),
    zDM: requireFiniteNumber(params.zDM, 'z_d_m', {minValue: 0.0}),
    zRM: requireFiniteNumber(params.zRM, 'z_r_m', {minValue: 0.0}),
    maxFrameAgeS: requireFiniteNumber(params.maxFrameAgeS, 'max_frame_age_s', {minValue: 0.0}),
  };
}

export interface SSMResult {
  readonly vRobotMps: number;
  readonly frameAgeS: number;
  readonly tEffS: number;
  readonly tStopS: number;
  readonly sHM: number;
  readonly sRM: number;
  readonly sSM: number;
  readonly cM: number;
  readonly zDM: number;
  readonly zRM: number;
  readonly sPM: number;
}

/** Protective separation distance S_p(t_0) = S_h + S_r + S_s + C + Z_d + Z_r. */
export function computeSsmDistance(
  vRobotMps: number,
  params: SSMParams = DEFAULT_SSM_PARAMS,
  frameAgeS = 0.0,
): SSMResult {
  const p = validateSSMParams(params);
  const vR = requireFiniteNumber(vRobotMps, 'v_robot_mps', {minValue: 0.0});
  const age = requireFiniteNumber(frameAgeS, 'frame_age_s', {minValue: 0.0});
  const tEff = p.tReactionS + age;
  const tStop = vR / p.aDecMps2;
  const sH = p.vHumanMps * (tEff + tStop);
  const sR = vR * tEff;
  const sS = (vR * vR) / (2.0 * p.aDecMps2);
  const sP = sH + sR + sS + p.intrusionCM + p.zDM + p.zRM;
  return {
    vRobotMps: vR,
    frameAgeS: age,
    tEffS: tEff,
    tStopS: tStop,
    sHM: sH,
    sRM: sR,
    sSM: sS,
    cM: p.intrusionCM,
    zDM: p.zDM,
    zRM: p.zRM,
    sPM: sP,
  };
}

/**
 * Closed-form inverse of computeSsmDistance() for maximum safe robot speed (m/s).
 * Uses rationalized positive quadratic root to avoid catastrophic cancellation
 * when 2 * a * d_avail << b^2.
 */
export function ssmMaxRobotSpeed(
  separationM: number,
  params: SSMParams = DEFAULT_SSM_PARAMS,
  frameAgeS = 0.0,
): number {
  const p = validateSSMParams(params);
  const sep = requireFiniteNumber(separationM, 'separation_m');
  const age = requireFiniteNumber(frameAgeS, 'frame_age_s', {minValue: 0.0});
  const tEff = p.tReactionS + age;
  const staticMargin = p.vHumanMps * tEff + p.intrusionCM + p.zDM + p.zRM;
  const dAvail = sep - staticMargin;
  if (dAvail <= 0.0) {
    return 0.0;
  }
  const a = p.aDecMps2;
  const b = a * tEff + p.vHumanMps;
  const disc = b * b + 2.0 * a * dAvail;
  return (2.0 * a * dAvail) / (Math.sqrt(disc) + b);
}

export interface BrakingEnvelopeResult {
  readonly prevSpeedMps: number;
  readonly currSpeedMps: number;
  readonly dtS: number;
  readonly measuredDecelMps2: number;
  readonly minRequiredDecelMps2: number;
  readonly withinEnvelope: boolean;
  readonly nominalStoppingDistanceM: number;
  readonly actualStoppingDistanceEstM: number | null;
}

/** Verify whether observed braking deceleration satisfies the required minimum. */
export function checkBrakingEnvelope(
  prevSpeedMps: number,
  currSpeedMps: number,
  dtS: number,
  minRequiredDecelMps2: number,
  toleranceMps2 = 1e-9,
): BrakingEnvelopeResult {
  const prevV = requireFiniteNumber(prevSpeedMps, 'prev_speed_mps', {minValue: 0.0});
  const currV = requireFiniteNumber(currSpeedMps, 'curr_speed_mps', {minValue: 0.0});
  const dt = requireFiniteNumber(dtS, 'dt_s', {strictMin: 0.0});
  const minReq = requireFiniteNumber(minRequiredDecelMps2, 'min_required_decel_mps2', {strictMin: 0.0});
  const tol = requireFiniteNumber(toleranceMps2, 'tolerance_mps2', {minValue: 0.0});

  const measuredDecel = (prevV - currV) / dt;
  const haltedWithinTick = currV === 0.0;
  const within = haltedWithinTick || measuredDecel + tol >= minReq;
  const nomStopDist = (prevV * prevV) / (2.0 * minReq);
  let actualStopDist: number | null;
  if (measuredDecel > 0.0) {
    actualStopDist = (prevV * prevV) / (2.0 * measuredDecel);
  } else if (prevV === 0.0) {
    actualStopDist = 0.0;
  } else {
    actualStopDist = null;
  }
  return {
    prevSpeedMps: prevV,
    currSpeedMps: currV,
    dtS: dt,
    measuredDecelMps2: measuredDecel,
    minRequiredDecelMps2: minReq,
    withinEnvelope: within,
    nominalStoppingDistanceM: nomStopDist,
    actualStoppingDistanceEstM: actualStopDist,
  };
}

export interface BrakeDropResult {
  readonly brakeDelayS: number;
  readonly massKg: number;
  readonly gravityMps2: number;
  readonly freeFallSpeedMps: number;
  readonly freeFallDropM: number;
  readonly kineticEnergyGainJ: number;
  readonly safeStopModeHint: 'SS1' | 'already_engaged';
}

export interface BrakeDropDict {
  readonly brake_delay_s: number;
  readonly mass_kg: number;
  readonly gravity_mps2: number;
  readonly free_fall_speed_mps: number;
  readonly free_fall_drop_m: number;
  readonly kinetic_energy_gain_j: number;
  readonly safe_stop_mode_hint: 'SS1' | 'already_engaged';
}

export function brakeDropToDict(r: BrakeDropResult): BrakeDropDict {
  return {
    brake_delay_s: r.brakeDelayS,
    mass_kg: r.massKg,
    gravity_mps2: r.gravityMps2,
    free_fall_speed_mps: r.freeFallSpeedMps,
    free_fall_drop_m: r.freeFallDropM,
    kinetic_energy_gain_j: r.kineticEnergyGainJ,
    safe_stop_mode_hint: r.safeStopModeHint,
  };
}

/** Kinematics of un-braked gravity fall during STO-before-brake engagement lag. */
export function diagnoseBrakeDrop(
  brakeDelayS: number,
  massKg = 0.0,
  gravityMps2 = 9.81,
): BrakeDropResult {
  const delay = requireFiniteNumber(brakeDelayS, 'brake_delay_s', {minValue: 0.0});
  const mass = requireFiniteNumber(massKg, 'mass_kg', {minValue: 0.0});
  const g = requireFiniteNumber(gravityMps2, 'gravity_mps2', {minValue: 0.0});
  const vDrop = g * delay;
  const hDrop = 0.5 * g * delay * delay;
  const eGain = mass * g * hDrop;
  const hint: 'SS1' | 'already_engaged' = delay > 0.0 ? 'SS1' : 'already_engaged';
  return {
    brakeDelayS: delay,
    massKg: mass,
    gravityMps2: g,
    freeFallSpeedMps: vDrop,
    freeFallDropM: hDrop,
    kineticEnergyGainJ: eGain,
    safeStopModeHint: hint,
  };
}

// ============================================================================
// simulator.py 1:1 mirror
// ============================================================================

export interface RobotSafetyConfig {
  readonly dtS: number;
  readonly mRKg: number;
  readonly mHKg: number;
  readonly kHNPerM: number;
  readonly kRNPerM: number;
  readonly effectiveAreaM2: number;
  readonly forceLimitN: number;
  readonly pressureLimitPa: number;
  readonly ssm: SSMParams;
  readonly maxSpeedMps: number;
  readonly maxAccelMps2: number;
  readonly minBrakingDecelMps2: number;
  readonly actualDecelMps2: number;
  readonly minCmdIntervalS: number;
  readonly brakeDelayS: number;
  readonly enforceSsm: boolean;
  readonly enforcePflCap: boolean;
  readonly enforceFrameAgeGate: boolean;
}

export const DEFAULT_ROBOT_SAFETY_CONFIG: RobotSafetyConfig = {
  dtS: 0.01,
  mRKg: 4.0,
  mHKg: 2.5,
  kHNPerM: 40_000.0,
  kRNPerM: Number.POSITIVE_INFINITY,
  effectiveAreaM2: 2.0e-3,
  // Synthetic teaching budgets (NOT ISO Annex A tables).
  forceLimitN: 100.0,
  pressureLimitPa: 250_000.0,
  ssm: DEFAULT_SSM_PARAMS,
  maxSpeedMps: 1.5,
  maxAccelMps2: 2.0,
  minBrakingDecelMps2: 5.0,
  actualDecelMps2: 5.0,
  minCmdIntervalS: 0.05,
  brakeDelayS: 0.04,
  enforceSsm: true,
  enforcePflCap: true,
  enforceFrameAgeGate: true,
};

function makeConfig(overrides: Partial<RobotSafetyConfig> = {}): RobotSafetyConfig {
  const merged: RobotSafetyConfig = {
    ...DEFAULT_ROBOT_SAFETY_CONFIG,
    ...overrides,
    ssm: validateSSMParams(overrides.ssm ?? DEFAULT_SSM_PARAMS),
  };
  return {
    ...merged,
    dtS: requireFiniteNumber(merged.dtS, 'dt_s', {strictMin: 0.0}),
    mRKg: requireFiniteNumber(merged.mRKg, 'm_r_kg', {strictMin: 0.0}),
    mHKg: requireFiniteNumber(merged.mHKg, 'm_h_kg', {strictMin: 0.0, allowPosInf: true}),
    kHNPerM: requireFiniteNumber(merged.kHNPerM, 'k_h_n_per_m', {strictMin: 0.0}),
    kRNPerM: requireFiniteNumber(merged.kRNPerM, 'k_r_n_per_m', {strictMin: 0.0, allowPosInf: true}),
    effectiveAreaM2: requireFiniteNumber(merged.effectiveAreaM2, 'effective_area_m2', {strictMin: 0.0}),
    forceLimitN: requireFiniteNumber(merged.forceLimitN, 'force_limit_n', {strictMin: 0.0}),
    pressureLimitPa: requireFiniteNumber(merged.pressureLimitPa, 'pressure_limit_pa', {strictMin: 0.0}),
    maxSpeedMps: requireFiniteNumber(merged.maxSpeedMps, 'max_speed_mps', {minValue: 0.0}),
    maxAccelMps2: requireFiniteNumber(merged.maxAccelMps2, 'max_accel_mps2', {strictMin: 0.0}),
    minBrakingDecelMps2: requireFiniteNumber(merged.minBrakingDecelMps2, 'min_braking_decel_mps2', {strictMin: 0.0}),
    actualDecelMps2: requireFiniteNumber(merged.actualDecelMps2, 'actual_decel_mps2', {minValue: 0.0}),
    minCmdIntervalS: requireFiniteNumber(merged.minCmdIntervalS, 'min_cmd_interval_s', {minValue: 0.0}),
    brakeDelayS: requireFiniteNumber(merged.brakeDelayS, 'brake_delay_s', {minValue: 0.0}),
  };
}

export interface SimTick {
  readonly tick: number;
  readonly tS: number;
  readonly xRobotM: number;
  readonly xHumanM: number;
  readonly separationM: number;
  readonly vRobotMps: number;
  readonly vCmdMps: number;
  readonly vCmdThrottled: boolean;
  readonly vSsmCapMps: number | null;
  readonly vPflCapMps: number | null;
  readonly frameAgeS: number | null;
  readonly sPM: number | null;
  readonly ssmTriggered: boolean;
  readonly brakingActive: boolean;
  readonly decelFaultDetected: boolean;
  readonly staleFrameFault: boolean;
  readonly estopLatched: boolean;
  readonly estopReason: string;
  readonly impactDetected: boolean;
  readonly impactForceN: number;
  readonly impactPressurePa: number;
  readonly measuredDecelMps2: number;
  readonly state: SafetyState;
}

export interface SimSummary {
  readonly scenario: string;
  readonly mode: string;
  readonly ticks: number;
  readonly durationS: number;
  readonly minSeparationM: number;
  readonly maxRobotSpeedMps: number;
  readonly maxRelSpeedMps: number;
  readonly minSPM: number | null;
  readonly maxSPM: number | null;
  readonly ssmTriggerCount: number;
  readonly staleFrameCount: number;
  readonly decelFaultCount: number;
  readonly estopLatched: boolean;
  readonly estopReason: string;
  readonly impactOccurred: boolean;
  readonly impactRelSpeedMps: number;
  readonly impactForceN: number;
  readonly impactPressurePa: number;
  readonly forceExceeded: boolean;
  readonly pressureExceeded: boolean;
  readonly limitingFactor: string;
  readonly brakingDistanceM: number;
  readonly finalRobotSpeedMps: number;
  readonly finalState: SafetyState;
  readonly brakeDropM: number;
  readonly brakeDropSpeedMps: number;
  readonly brakeDropHint: string;
}

export interface SimSummaryDict {
  readonly scenario: string;
  readonly mode: string;
  readonly ticks: number;
  readonly duration_s: number;
  readonly min_separation_m: number;
  readonly max_robot_speed_mps: number;
  readonly max_rel_speed_mps: number;
  readonly min_s_p_m: number | null;
  readonly max_s_p_m: number | null;
  readonly ssm_trigger_count: number;
  readonly stale_frame_count: number;
  readonly decel_fault_count: number;
  readonly estop_latched: boolean;
  readonly estop_reason: string;
  readonly impact_occurred: boolean;
  readonly impact_rel_speed_mps: number;
  readonly impact_force_n: number;
  readonly impact_pressure_pa: number;
  readonly force_exceeded: boolean;
  readonly pressure_exceeded: boolean;
  readonly limiting_factor: string;
  readonly braking_distance_m: number;
  readonly final_robot_speed_mps: number;
  readonly final_state: SafetyState;
  readonly brake_drop_m: number;
  readonly brake_drop_speed_mps: number;
  readonly brake_drop_hint: string;
}

export function simSummaryToDict(s: SimSummary): SimSummaryDict {
  return {
    scenario: s.scenario,
    mode: s.mode,
    ticks: s.ticks,
    duration_s: s.durationS,
    min_separation_m: s.minSeparationM,
    max_robot_speed_mps: s.maxRobotSpeedMps,
    max_rel_speed_mps: s.maxRelSpeedMps,
    min_s_p_m: s.minSPM,
    max_s_p_m: s.maxSPM,
    ssm_trigger_count: s.ssmTriggerCount,
    stale_frame_count: s.staleFrameCount,
    decel_fault_count: s.decelFaultCount,
    estop_latched: s.estopLatched,
    estop_reason: s.estopReason,
    impact_occurred: s.impactOccurred,
    impact_rel_speed_mps: s.impactRelSpeedMps,
    impact_force_n: s.impactForceN,
    impact_pressure_pa: s.impactPressurePa,
    force_exceeded: s.forceExceeded,
    pressure_exceeded: s.pressureExceeded,
    limiting_factor: s.limitingFactor,
    braking_distance_m: s.brakingDistanceM,
    final_robot_speed_mps: s.finalRobotSpeedMps,
    final_state: s.finalState,
    brake_drop_m: s.brakeDropM,
    brake_drop_speed_mps: s.brakeDropSpeedMps,
    brake_drop_hint: s.brakeDropHint,
  };
}

function validateFrameAge(
  frameAgeS: unknown,
  maxFrameAgeS: number,
): readonly [boolean, number | null, string] {
  if (frameAgeS === null || frameAgeS === undefined) {
    return [false, null, 'FRAME_AGE_MISSING'];
  }
  if (typeof frameAgeS !== 'number') {
    return [false, null, 'FRAME_AGE_INVALID_TYPE'];
  }
  if (Number.isNaN(frameAgeS) || !Number.isFinite(frameAgeS)) {
    return [false, null, 'FRAME_AGE_NON_FINITE'];
  }
  if (frameAgeS < 0.0) {
    return [false, frameAgeS, 'FRAME_AGE_NEGATIVE'];
  }
  if (frameAgeS > maxFrameAgeS) {
    return [false, frameAgeS, 'FRAME_STALE'];
  }
  return [true, frameAgeS, 'OK'];
}

export interface SimulatorInitOptions {
  readonly initialRobotXM?: number;
  readonly initialHumanXM?: number;
  readonly initialRobotSpeedMps?: number;
  readonly startArmed?: boolean;
}

export interface StepOptions {
  readonly estopRequest?: boolean;
  readonly estopReason?: string;
}

/** Deterministic 100 Hz 1D approach/braking loop with fail-closed safety monitor. */
export class SafetyEnvelopeSimulator {
  readonly config: RobotSafetyConfig;
  xRobotM: number;
  xHumanM: number;
  vRobotMps: number;
  state: SafetyState;
  estopLatched: boolean;
  estopReason: string;
  tickIndex: number;
  tS: number;
  private lastCmdAcceptT: number | null;
  private acceptedCmdV: number;
  readonly history: SimTick[];

  private impactOccurred: boolean;
  private impactRelSpeed: number;
  private impactForce: number;
  private impactPressure: number;
  private forceExceeded: boolean;
  private pressureExceeded: boolean;
  private limitingFactor: string;
  private brakingStartX: number | null;
  private brakingEndX: number | null;
  private ssmStopping: boolean;

  constructor(config?: Partial<RobotSafetyConfig>, options: SimulatorInitOptions = {}) {
    this.config = makeConfig(config);
    this.xRobotM = requireFiniteNumber(options.initialRobotXM ?? 0.0, 'initial_robot_x_m');
    this.xHumanM = requireFiniteNumber(options.initialHumanXM ?? 2.0, 'initial_human_x_m');
    if (this.xHumanM < this.xRobotM) {
      throw new Error('initial_human_x_m must be >= initial_robot_x_m');
    }
    this.vRobotMps = requireFiniteNumber(
      options.initialRobotSpeedMps ?? 0.0,
      'initial_robot_speed_mps',
      {minValue: 0.0},
    );
    const startArmed = options.startArmed ?? true;
    this.state = startArmed ? STATE_ARMED : STATE_SAFE_IDLE;
    this.estopLatched = false;
    this.estopReason = '';
    this.tickIndex = 0;
    this.tS = 0.0;
    this.lastCmdAcceptT = null;
    this.acceptedCmdV = this.vRobotMps;
    this.history = [];

    this.impactOccurred = false;
    this.impactRelSpeed = 0.0;
    this.impactForce = 0.0;
    this.impactPressure = 0.0;
    this.forceExceeded = false;
    this.pressureExceeded = false;
    this.limitingFactor = 'none';
    this.brakingStartX = null;
    this.brakingEndX = null;
    this.ssmStopping = false;
  }

  get separationM(): number {
    return Math.max(0.0, this.xHumanM - this.xRobotM);
  }

  get lastAcceptedCmdTimeS(): number | null {
    return this.lastCmdAcceptT;
  }

  /** Unthrottled safety bypass: immediately latches ESTOP and zeroes commanded motion. */
  triggerEstop(reason = 'operator_estop'): void {
    const label =
      typeof reason === 'string' && reason.trim().length > 0
        ? reason.trim()
        : 'operator_estop';
    if (!this.estopLatched) {
      this.estopReason = label;
    }
    this.estopLatched = true;
    this.state = STATE_ESTOP_LATCHED;
    this.acceptedCmdV = 0.0;
  }

  /**
   * Reset ESTOP latch ONLY with strict `operatorAck === true`, halted speed, and cleared fault.
   * Transitions to SAFE_IDLE (zero motion), never directly back to ARMED cruise.
   */
  resetEstop(operatorAck: unknown, faultCleared = true): boolean {
    if (operatorAck !== true) {
      return false;
    }
    if (faultCleared !== true) {
      return false;
    }
    if (this.vRobotMps > 1e-9) {
      return false;
    }
    if (!this.estopLatched) {
      return true;
    }
    this.estopLatched = false;
    this.estopReason = '';
    this.state = STATE_SAFE_IDLE;
    this.acceptedCmdV = 0.0;
    this.brakingStartX = null;
    this.brakingEndX = null;
    return true;
  }

  /** Explicitly transition SAFE_IDLE -> ARMED after manual acknowledgement. */
  arm(operatorAck: unknown): boolean {
    if (operatorAck !== true) {
      return false;
    }
    if (this.estopLatched) {
      return false;
    }
    this.state = STATE_ARMED;
    return true;
  }

  /** Advance the simulation by one fixed tick dtS. */
  step(
    vCmdMps: number,
    vHumanTowardMps = 0.0,
    frameAgeS: unknown = 0.0,
    options: StepOptions = {},
  ): SimTick {
    const cfg = this.config;
    const dt = cfg.dtS;
    const vCmd = requireFiniteNumber(vCmdMps, 'v_cmd_mps', {minValue: 0.0});
    const vHToward = requireFiniteNumber(vHumanTowardMps, 'v_human_toward_mps', {minValue: 0.0});

    // 1. Unthrottled emergency stop bypass runs ahead of throttle/motion logic.
    if (options.estopRequest === true) {
      this.triggerEstop(options.estopReason ?? 'operator_estop');
    }

    // 2. Non-stop command throttle (demonstrates why estop MUST bypass throttling).
    let throttled = false;
    let effCmdV: number;
    if (!this.estopLatched && this.state === STATE_ARMED) {
      if (
        this.lastCmdAcceptT !== null &&
        this.tS - this.lastCmdAcceptT + 1e-12 < cfg.minCmdIntervalS
      ) {
        throttled = true;
        effCmdV = this.acceptedCmdV;
      } else {
        this.lastCmdAcceptT = this.tS;
        this.acceptedCmdV = vCmd;
        effCmdV = vCmd;
      }
    } else {
      effCmdV = 0.0;
    }

    // 3. Frame-age / missing / non-finite gate (fail-closed).
    let staleFault = false;
    const [ageOk, validAge, ageReason] = validateFrameAge(frameAgeS, cfg.ssm.maxFrameAgeS);
    if (cfg.enforceFrameAgeGate && !ageOk) {
      staleFault = true;
      this.triggerEstop(ageReason);
    }

    // 4. Evaluate SSM and PFL speed limits when age is valid and finite.
    const sepBefore = this.separationM;
    let sPVal: number | null = null;
    let vSsmCap: number | null = null;
    let vPflCap: number | null = null;
    let ssmTriggered = false;

    const kEff = seriesStiffness(cfg.kHNPerM, cfg.kRNPerM);
    if (ageOk && validAge !== null) {
      const ssmRes = computeSsmDistance(this.vRobotMps, cfg.ssm, validAge);
      sPVal = ssmRes.sPM;
      if (cfg.enforceSsm) {
        vSsmCap = ssmMaxRobotSpeed(sepBefore, cfg.ssm, validAge);
        if (sepBefore <= sPVal || this.ssmStopping) {
          ssmTriggered = true;
          this.ssmStopping = true;
        }
      }
    } else if (cfg.enforceSsm) {
      vSsmCap = 0.0;
      this.ssmStopping = true;
    }

    if (cfg.enforcePflCap) {
      const pflRef = evaluateImpact(
        cfg.mRKg,
        cfg.mHKg,
        kEff,
        0.0,
        cfg.forceLimitN,
        cfg.pressureLimitPa,
        cfg.effectiveAreaM2,
      );
      vPflCap = Math.max(0.0, pflRef.maxAllowedRelSpeedMps - vHToward);
    }

    // 5. Select target velocity and braking mode.
    const prevV = this.vRobotMps;
    let brakingActive = false;
    let targetV: number;
    if (
      this.estopLatched ||
      this.state !== STATE_ARMED ||
      ssmTriggered ||
      this.impactOccurred
    ) {
      targetV = 0.0;
      brakingActive = prevV > 0.0;
    } else {
      let cap = cfg.maxSpeedMps;
      if (vSsmCap !== null) {
        cap = Math.min(cap, vSsmCap);
      }
      if (vPflCap !== null) {
        cap = Math.min(cap, vPflCap);
      }
      targetV = Math.min(effCmdV, cap);
      if (targetV < prevV - 1e-12) {
        brakingActive = true;
      }
    }

    // 6. Apply acceleration / braking limits.
    let nextV: number;
    if (this.impactOccurred) {
      nextV = 0.0;
    } else if (targetV >= prevV) {
      nextV = Math.min(targetV, prevV + cfg.maxAccelMps2 * dt);
    } else {
      nextV = Math.max(targetV, prevV - cfg.actualDecelMps2 * dt);
    }

    // 7. Braking deceleration envelope check (only during active stop/emergency braking).
    let decelFault = false;
    const measuredDecel = (prevV - nextV) / dt;
    const activeStopBrake =
      (this.estopLatched || ssmTriggered) && prevV > 1e-9 && !this.impactOccurred;
    if (activeStopBrake) {
      if (this.brakingStartX === null) {
        this.brakingStartX = this.xRobotM;
      }
      const env = checkBrakingEnvelope(prevV, nextV, dt, cfg.minBrakingDecelMps2);
      if (!env.withinEnvelope) {
        decelFault = true;
        this.triggerEstop('DECEL_ENVELOPE_VIOLATION');
      }
    }

    // 8. Advance 1D kinematics (trapezoidal position integration).
    const avgV = 0.5 * (prevV + nextV);
    this.xRobotM += avgV * dt;
    this.xHumanM -= vHToward * dt;
    if (
      activeStopBrake &&
      nextV === 0.0 &&
      this.brakingStartX !== null &&
      this.brakingEndX === null
    ) {
      this.brakingEndX = this.xRobotM;
    }

    // 9. Detect first contact impact.
    let impactNow = false;
    let impactF = 0.0;
    let impactP = 0.0;
    let sepAfter = this.separationM;
    if (!this.impactOccurred && this.xHumanM <= this.xRobotM && prevV + vHToward > 0.0) {
      impactNow = true;
      this.impactOccurred = true;
      const vRel = prevV + vHToward;
      const imp = evaluateImpact(
        cfg.mRKg,
        cfg.mHKg,
        kEff,
        vRel,
        cfg.forceLimitN,
        cfg.pressureLimitPa,
        cfg.effectiveAreaM2,
      );
      this.impactRelSpeed = vRel;
      this.impactForce = imp.peakForceN;
      this.impactPressure = imp.peakPressurePa;
      this.forceExceeded = imp.forceExceeded;
      this.pressureExceeded = imp.pressureExceeded;
      this.limitingFactor = imp.limitingFactor;
      impactF = imp.peakForceN;
      impactP = imp.peakPressurePa;
      this.xRobotM = this.xHumanM;
      sepAfter = 0.0;
      nextV = 0.0;
      if (cfg.enforceSsm || cfg.enforcePflCap) {
        this.triggerEstop('IMPACT_DETECTED');
      }
    }

    // Clear transient SSM protective stop hold once halted and separation exceeds rest margin.
    if (this.ssmStopping && nextV === 0.0 && ageOk && validAge !== null) {
      const sPRest = computeSsmDistance(0.0, cfg.ssm, validAge).sPM;
      if (sepAfter > sPRest) {
        this.ssmStopping = false;
      }
    }

    this.vRobotMps = nextV;
    const record: SimTick = {
      tick: this.tickIndex,
      tS: round6(this.tS),
      xRobotM: this.xRobotM,
      xHumanM: this.xHumanM,
      separationM: sepAfter,
      vRobotMps: this.vRobotMps,
      vCmdMps: vCmd,
      vCmdThrottled: throttled,
      vSsmCapMps: vSsmCap,
      vPflCapMps: vPflCap,
      frameAgeS: validAge !== null && Number.isFinite(validAge) ? validAge : null,
      sPM: sPVal,
      ssmTriggered,
      brakingActive,
      decelFaultDetected: decelFault,
      staleFrameFault: staleFault,
      estopLatched: this.estopLatched,
      estopReason: this.estopReason,
      impactDetected: impactNow,
      impactForceN: impactF,
      impactPressurePa: impactP,
      measuredDecelMps2: measuredDecel,
      state: this.state,
    };
    this.history.push(record);
    this.tickIndex += 1;
    this.tS += dt;
    return record;
  }

  summarize(scenario: string, mode: string): SimSummary {
    const cfg = this.config;
    if (this.history.length === 0) {
      throw new Error('Cannot summarize an empty simulation history');
    }
    let minSep = Number.POSITIVE_INFINITY;
    let maxSpeed = 0.0;
    let maxRel = 0.0;
    let minSP: number | null = null;
    let maxSP: number | null = null;
    let ssmCount = 0;
    let staleCount = 0;
    let decelCount = 0;

    for (const t of this.history) {
      if (t.separationM < minSep) minSep = t.separationM;
      if (t.vRobotMps > maxSpeed) maxSpeed = t.vRobotMps;
      if (t.vRobotMps > maxRel) maxRel = t.vRobotMps;
      if (t.sPM !== null) {
        minSP = minSP === null ? t.sPM : Math.min(minSP, t.sPM);
        maxSP = maxSP === null ? t.sPM : Math.max(maxSP, t.sPM);
      }
      if (t.ssmTriggered) ssmCount += 1;
      if (t.staleFrameFault) staleCount += 1;
      if (t.decelFaultDetected) decelCount += 1;
    }
    if (this.impactOccurred && this.impactRelSpeed > maxRel) {
      maxRel = this.impactRelSpeed;
    }

    let brakingDist = 0.0;
    if (this.brakingStartX !== null) {
      const endX = this.brakingEndX !== null ? this.brakingEndX : this.xRobotM;
      brakingDist = Math.max(0.0, endX - this.brakingStartX);
    }

    const drop = diagnoseBrakeDrop(cfg.brakeDelayS, cfg.mRKg);
    return {
      scenario,
      mode,
      ticks: this.history.length,
      durationS: round6(this.history.length * cfg.dtS),
      minSeparationM: minSep,
      maxRobotSpeedMps: maxSpeed,
      maxRelSpeedMps: maxRel,
      minSPM: minSP,
      maxSPM: maxSP,
      ssmTriggerCount: ssmCount,
      staleFrameCount: staleCount,
      decelFaultCount: decelCount,
      estopLatched: this.estopLatched,
      estopReason: this.estopReason,
      impactOccurred: this.impactOccurred,
      impactRelSpeedMps: this.impactRelSpeed,
      impactForceN: this.impactForce,
      impactPressurePa: this.impactPressure,
      forceExceeded: this.forceExceeded,
      pressureExceeded: this.pressureExceeded,
      limitingFactor: this.limitingFactor,
      brakingDistanceM: brakingDist,
      finalRobotSpeedMps: this.vRobotMps,
      finalState: this.state,
      brakeDropM: drop.freeFallDropM,
      brakeDropSpeedMps: drop.freeFallSpeedMps,
      brakeDropHint: drop.safeStopModeHint,
    };
  }
}

// ============================================================================
// run_sandbox.py 1:1 mirror (exact Python JSON schema)
// ============================================================================

export function runNominalCruise() {
  const sim = new SafetyEnvelopeSimulator(
    {enforceSsm: true, enforcePflCap: false},
    {initialRobotXM: 0.0, initialHumanXM: 2.0},
  );
  for (let i = 0; i < 200; i++) {
    sim.step(0.25, 0.2, 0.02);
  }
  return {
    experiment: 'nominal_cruise',
    summary: simSummaryToDict(sim.summarize('nominal_cruise', 'protected')),
  };
}

export function runOverspeedCollision() {
  const modes: readonly (readonly [string, boolean, boolean])[] = [
    ['unprotected', false, false],
    ['pfl_only', false, true],
    ['ssm_and_pfl', true, true],
  ];
  const rows: SimSummaryDict[] = [];
  const histories: Record<string, readonly SimTick[]> = {};
  for (const [modeName, useSsm, usePfl] of modes) {
    const sim = new SafetyEnvelopeSimulator(
      {
        mRKg: 4.0,
        mHKg: 2.5,
        kHNPerM: 40_000.0,
        kRNPerM: Number.POSITIVE_INFINITY,
        forceLimitN: 100.0,
        pressureLimitPa: 250_000.0,
        effectiveAreaM2: 2.0e-3,
        enforceSsm: useSsm,
        enforcePflCap: usePfl,
      },
      {
        initialRobotXM: 0.0,
        initialHumanXM: 1.2,
        initialRobotSpeedMps: usePfl ? 0.0 : 0.8,
      },
    );
    for (let i = 0; i < 320; i++) {
      sim.step(0.8, 0.0, 0.0);
    }
    rows.push(simSummaryToDict(sim.summarize('overspeed_collision', modeName)));
    histories[modeName] = sim.history;
  }
  return {
    payload: {experiment: 'overspeed_collision', modes: rows},
    histories,
  };
}

export function runClampingVsTransient() {
  const kH = 40_000.0;
  const kPadded = seriesStiffness(kH, 12_000.0);
  const fBudget = 100.0;
  const pBudget = 250_000.0;
  const vDemo = 0.5;
  const specs: readonly (readonly [string, number, number, number, number])[] = [
    ['A_light_free_rigid', 4.0, 2.5, kH, 2.0e-3],
    ['B_light_clamping_rigid', 4.0, Number.POSITIVE_INFINITY, kH, 2.0e-3],
    ['C_heavy_free_rigid', 10.0, 2.5, kH, 2.0e-3],
    ['D_heavy_free_padded', 10.0, 2.5, kPadded, 2.0e-3],
    ['E_heavy_free_padded_sharp_edge', 10.0, 2.5, kPadded, 2.0e-4],
  ];
  const rows = specs.map(([label, mR, mH, kEff, area]) => {
    const res = evaluateImpact(mR, mH, kEff, vDemo, fBudget, pBudget, area);
    return {case: label, ...impactResultToDict(res)};
  });
  return {
    experiment: 'clamping_vs_transient',
    force_limit_n: fBudget,
    pressure_limit_pa: pBudget,
    v_rel_mps: vDemo,
    cases: rows,
  };
}

export function runStaleFrameMargin() {
  const sim = new SafetyEnvelopeSimulator(
    {enforceSsm: true, enforcePflCap: false},
    {initialRobotXM: 0.0, initialHumanXM: 1.8},
  );
  const rampSamples: Record<string, number | null>[] = [];
  const recordedAges = new Set<number>();
  for (let tick = 0; tick < 160; tick++) {
    const t = tick * sim.config.dtS;
    let age: number;
    if (t < 0.35) age = 0.0;
    else if (t < 0.6) age = 0.1;
    else if (t < 0.9) age = 0.2;
    else if (t < 1.1) age = 0.25;
    else age = 0.3;
    const prevV = sim.vRobotMps;
    const rec = sim.step(0.6, 0.0, age);
    if (
      (age === 0.0 || age === 0.1 || age === 0.2 || age === 0.25) &&
      !recordedAges.has(age) &&
      Math.abs(prevV - 0.6) < 1e-6
    ) {
      recordedAges.add(age);
      rampSamples.push({
        frame_age_s: age,
        v_robot_mps: prevV,
        s_p_m: rec.sPM,
        separation_m: rec.separationM,
        v_ssm_cap_mps: rec.vSsmCapMps,
      });
    }
  }
  return {
    experiment: 'stale_frame_margin',
    ramp_samples_at_0p60_mps: rampSamples,
    summary: simSummaryToDict(sim.summarize('stale_frame_margin', 'protected')),
  };
}

export function runEstopBraking() {
  const sim = new SafetyEnvelopeSimulator(
    {enforceSsm: true, enforcePflCap: false, brakeDelayS: 0.04, mRKg: 4.0},
    {initialRobotXM: 0.0, initialHumanXM: 3.0},
  );
  for (let i = 0; i < 51; i++) {
    sim.step(0.6, 0.0, 0.0);
  }
  const estopTick = sim.step(0.6, 0.0, 0.0, {
    estopRequest: true,
    estopReason: 'operator_mushroom_estop',
  });
  const resetWhileMoving = sim.resetEstop(true);
  for (let i = 0; i < 30; i++) {
    sim.step(0.6, 0.0, 0.0);
  }
  const invalidAcks: readonly [string, unknown][] = [
    ['False', false],
    ['0', 0],
    ['1', 1],
    ["'true'", 'true'],
    ["'false'", 'false'],
    ['None', null],
    ['[True]', [true]],
  ];
  const invalidAckResults: Record<string, boolean> = {};
  for (const [key, val] of invalidAcks) {
    invalidAckResults[key] = sim.resetEstop(val);
  }
  const stillLatchedAfterInvalid = sim.estopLatched;
  const validReset = sim.resetEstop(true);
  const stateAfterReset = sim.state;
  for (let i = 0; i < 20; i++) {
    sim.step(0.6, 0.0, 0.0);
  }
  const drop = diagnoseBrakeDrop(sim.config.brakeDelayS, sim.config.mRKg);
  return {
    experiment: 'estop_braking',
    estop_tick: estopTick.tick,
    reset_while_moving_ok: resetWhileMoving,
    invalid_ack_results: invalidAckResults,
    still_latched_after_invalid: stillLatchedAfterInvalid,
    valid_reset_ok: validReset,
    state_after_reset: stateAfterReset,
    post_reset_speed_mps: sim.vRobotMps,
    brake_drop_diagnostic: brakeDropToDict(drop),
    summary: simSummaryToDict(sim.summarize('estop_braking', 'protected')),
  };
}

export function runDecelFault() {
  const rows: SimSummaryDict[] = [];
  const histories: Record<string, readonly SimTick[]> = {};
  for (const [label, actualDecel] of [
    ['nominal_decel', 5.0],
    ['degraded_decel', 1.5],
  ] as const) {
    const sim = new SafetyEnvelopeSimulator(
      {
        enforceSsm: true,
        enforcePflCap: false,
        minBrakingDecelMps2: 5.0,
        actualDecelMps2: actualDecel,
      },
      {
        initialRobotXM: 0.0,
        initialHumanXM: 0.5,
        initialRobotSpeedMps: 0.8,
      },
    );
    for (let i = 0; i < 80; i++) {
      sim.step(0.8, 0.0, 0.0);
    }
    rows.push(simSummaryToDict(sim.summarize('decel_fault', label)));
    histories[label] = sim.history;
  }
  const nomDist = Number(rows[0].braking_distance_m);
  const degDist = Number(rows[1].braking_distance_m);
  const ratio = nomDist > 0.0 ? degDist / nomDist : null;
  return {
    payload: {
      experiment: 'decel_fault',
      modes: rows,
      stopping_distance_ratio: ratio,
    },
    histories,
  };
}

export function runSensitivity() {
  const inertiaRows = [6, 100].map(n =>
    rotationalMassToDict(effectiveRotationalMass(0.0, 1e-4, n, 0.5)),
  );
  const inertiaRatio =
    inertiaRows[1].effective_mass_kg / inertiaRows[0].effective_mass_kg;

  const paddingRows = [5_000.0, 12_000.0, 40_000.0, Number.POSITIVE_INFINITY].map(kR => {
    const kEff = seriesStiffness(40_000.0, kR);
    const imp = evaluateImpact(10.0, 2.5, kEff, 0.5, 100.0, 250_000.0, 2.0e-3);
    return {
      k_r_n_per_m: Number.isFinite(kR) ? kR : null,
      k_eff_n_per_m: kEff,
      peak_force_n: imp.peakForceN,
      max_speed_force_mps: imp.maxSpeedForceMps,
    };
  });

  const ssmRows = [0.05, 0.1, 0.2, 0.35, 0.5].map(tR => {
    const params: SSMParams = {
      vHumanMps: 1.6,
      tReactionS: tR,
      aDecMps2: 5.0,
      intrusionCM: 0.0,
      zDM: 0.05,
      zRM: 0.02,
      maxFrameAgeS: 0.25,
    };
    const res = computeSsmDistance(0.8, params, 0.0);
    const vInv = ssmMaxRobotSpeed(res.sPM, params, 0.0);
    return {
      t_reaction_s: tR,
      s_h_m: res.sHM,
      s_r_m: res.sRM,
      s_s_m: res.sSM,
      s_p_m: res.sPM,
      inverse_err_mps: Math.abs(vInv - 0.8),
    };
  });

  return {
    experiment: 'sensitivity',
    reflected_inertia: inertiaRows,
    reflected_inertia_ratio: inertiaRatio,
    padding_sweep: paddingRows,
    ssm_reaction_sweep: ssmRows,
  };
}

export function runExperiments(experiment: ExperimentName | 'all' = 'all') {
  const selected: readonly ExperimentName[] =
    experiment === 'all' ? EXPERIMENT_NAMES : [experiment];
  const results: Record<string, unknown> = {};
  for (const name of selected) {
    switch (name) {
      case 'nominal_cruise':
        results[name] = runNominalCruise();
        break;
      case 'overspeed_collision':
        results[name] = runOverspeedCollision().payload;
        break;
      case 'clamping_vs_transient':
        results[name] = runClampingVsTransient();
        break;
      case 'stale_frame_margin':
        results[name] = runStaleFrameMargin();
        break;
      case 'estop_braking':
        results[name] = runEstopBraking();
        break;
      case 'decel_fault':
        results[name] = runDecelFault().payload;
        break;
      case 'sensitivity':
        results[name] = runSensitivity();
        break;
    }
  }
  return {
    disclaimer: TEACHING_DISCLAIMER,
    experiments: results,
  };
}

// ============================================================================
// Interactive playground presets, snapshot evaluator & live curves
// ============================================================================

export const PRESET_ORDER = [
  'nominal_cruise',
  'overspeed_collision',
  'clamping_b',
  'sharp_edge_e',
  'stale_frame_margin',
  'decel_fault',
] as const;

export type PresetId = (typeof PRESET_ORDER)[number];

export interface PlaygroundParams {
  readonly preset: PresetId;
  readonly vRobotMps: number;
  readonly vHumanTowardMps: number;
  readonly mRKg: number;
  readonly clampingMode: boolean;
  readonly effectiveAreaCm2: number;
  readonly kRigid: boolean;
  readonly kRFiniteNPerM: number;
  readonly frameAgeS: number;
  readonly separationM: number;
  readonly degradedDecel: boolean;
  readonly brakeDelayMs: number;
}

export function createPresetParams(preset: PresetId): PlaygroundParams {
  switch (preset) {
    case 'nominal_cruise':
      return {
        preset,
        vRobotMps: 0.25,
        vHumanTowardMps: 0.2,
        mRKg: 4.0,
        clampingMode: false,
        effectiveAreaCm2: 20.0,
        kRigid: true,
        kRFiniteNPerM: 12_000,
        frameAgeS: 0.02,
        separationM: 2.0,
        degradedDecel: false,
        brakeDelayMs: 40,
      };
    case 'overspeed_collision':
      return {
        preset,
        vRobotMps: 0.8,
        vHumanTowardMps: 0.0,
        mRKg: 4.0,
        clampingMode: false,
        effectiveAreaCm2: 20.0,
        kRigid: true,
        kRFiniteNPerM: 12_000,
        frameAgeS: 0.0,
        separationM: 1.2,
        degradedDecel: false,
        brakeDelayMs: 40,
      };
    case 'clamping_b':
      return {
        preset,
        vRobotMps: 0.5,
        vHumanTowardMps: 0.0,
        mRKg: 4.0,
        clampingMode: true,
        effectiveAreaCm2: 20.0,
        kRigid: true,
        kRFiniteNPerM: 12_000,
        frameAgeS: 0.0,
        separationM: 1.5,
        degradedDecel: false,
        brakeDelayMs: 40,
      };
    case 'sharp_edge_e':
      return {
        preset,
        vRobotMps: 0.5,
        vHumanTowardMps: 0.0,
        mRKg: 10.0,
        clampingMode: false,
        effectiveAreaCm2: 2.0,
        kRigid: false,
        kRFiniteNPerM: 12_000,
        frameAgeS: 0.0,
        separationM: 1.5,
        degradedDecel: false,
        brakeDelayMs: 40,
      };
    case 'stale_frame_margin':
      return {
        preset,
        vRobotMps: 0.6,
        vHumanTowardMps: 0.0,
        mRKg: 4.0,
        clampingMode: false,
        effectiveAreaCm2: 20.0,
        kRigid: true,
        kRFiniteNPerM: 12_000,
        frameAgeS: 0.3,
        separationM: 1.34,
        degradedDecel: false,
        brakeDelayMs: 40,
      };
    case 'decel_fault':
      return {
        preset,
        vRobotMps: 0.8,
        vHumanTowardMps: 0.0,
        mRKg: 4.0,
        clampingMode: false,
        effectiveAreaCm2: 20.0,
        kRigid: true,
        kRFiniteNPerM: 12_000,
        frameAgeS: 0.0,
        separationM: 0.5,
        degradedDecel: true,
        brakeDelayMs: 40,
      };
  }
}

export interface CurvePoint {
  readonly x: number;
  readonly v: number;
  readonly t: number;
}

export interface BrakingComparisonData {
  readonly wallXM: number;
  readonly unprotectedPts: readonly CurvePoint[];
  readonly pflOnlyPts: readonly CurvePoint[];
  readonly ssmPflPts: readonly CurvePoint[];
  readonly nominalDecelPts: readonly CurvePoint[];
  readonly degradedDecelPts: readonly CurvePoint[];
  readonly unprotectedSummary: SimSummary;
  readonly pflOnlySummary: SimSummary;
  readonly ssmPflSummary: SimSummary;
  readonly nominalDecelSummary: SimSummary;
  readonly degradedDecelSummary: SimSummary;
  readonly decelDistanceRatio: number | null;
}

export interface PlaygroundSnapshot {
  readonly mHKg: number;
  readonly kRNPerM: number;
  readonly kEffNPerM: number;
  readonly effectiveAreaM2: number;
  readonly impact: ImpactResult;
  readonly ssmNominal: SSMResult;
  readonly ssmCurrent: SSMResult;
  readonly frameStale: boolean;
  readonly ssmMarginM: number | null;
  readonly vSsmCapMps: number;
  readonly vSsmRoundTripErr: number | null;
  readonly vPflCapMps: number;
  readonly brakeDrop: BrakeDropResult;
  readonly braking: BrakingComparisonData;
}

function historyToCurve(
  ticks: readonly SimTick[],
  startX: number,
  startV: number,
): CurvePoint[] {
  const pts: CurvePoint[] = [{x: startX, v: startV, t: 0.0}];
  for (const row of ticks) {
    pts.push({x: row.xRobotM, v: row.vRobotMps, t: row.tS + 0.01});
  }
  return pts;
}

function simulateMode(
  params: PlaygroundParams,
  wallXM: number,
  initV: number,
  vCmd: number,
  actualDecel: number,
  enforceSsm: boolean,
  enforcePfl: boolean,
  enforceAgeGate: boolean,
  maxTicks: number,
  scenarioLabel: string,
  modeLabel: string,
): {pts: CurvePoint[]; summary: SimSummary} {
  const mHKg = params.clampingMode ? Number.POSITIVE_INFINITY : 2.5;
  const kRNPerM = params.kRigid ? Number.POSITIVE_INFINITY : params.kRFiniteNPerM;
  const sim = new SafetyEnvelopeSimulator(
    {
      mRKg: params.mRKg,
      mHKg,
      kHNPerM: 40_000.0,
      kRNPerM,
      effectiveAreaM2: params.effectiveAreaCm2 * 1e-4,
      forceLimitN: DEFAULT_ROBOT_SAFETY_CONFIG.forceLimitN,
      pressureLimitPa: DEFAULT_ROBOT_SAFETY_CONFIG.pressureLimitPa,
      minBrakingDecelMps2: 5.0,
      actualDecelMps2: actualDecel,
      brakeDelayS: params.brakeDelayMs / 1000,
      enforceSsm,
      enforcePflCap: enforcePfl,
      enforceFrameAgeGate: enforceAgeGate,
    },
    {
      initialRobotXM: 0.0,
      initialHumanXM: wallXM,
      initialRobotSpeedMps: initV,
    },
  );
  const ageForSim = params.frameAgeS;
  for (let i = 0; i < maxTicks; i++) {
    sim.step(vCmd, 0.0, ageForSim);
    if (sim.history[sim.history.length - 1].impactDetected) break;
    if (
      sim.vRobotMps === 0.0 &&
      i > 12 &&
      (sim.estopLatched || sim.history[sim.history.length - 1].ssmTriggered)
    ) {
      break;
    }
  }
  return {
    pts: historyToCurve(sim.history, 0.0, initV),
    summary: sim.summarize(scenarioLabel, modeLabel),
  };
}

export function evaluatePlaygroundSnapshot(params: PlaygroundParams): PlaygroundSnapshot {
  const mHKg = params.clampingMode ? Number.POSITIVE_INFINITY : 2.5;
  const kRNPerM = params.kRigid ? Number.POSITIVE_INFINITY : params.kRFiniteNPerM;
  const kEffNPerM = seriesStiffness(40_000.0, kRNPerM);
  const effectiveAreaM2 = params.effectiveAreaCm2 * 1e-4;

  const impact = evaluateImpact(
    params.mRKg,
    mHKg,
    kEffNPerM,
    params.vRobotMps,
    DEFAULT_ROBOT_SAFETY_CONFIG.forceLimitN,
    DEFAULT_ROBOT_SAFETY_CONFIG.pressureLimitPa,
    effectiveAreaM2,
  );

  const ssmNominal = computeSsmDistance(params.vRobotMps, DEFAULT_SSM_PARAMS, 0.0);
  const ssmCurrent = computeSsmDistance(
    params.vRobotMps,
    DEFAULT_SSM_PARAMS,
    params.frameAgeS,
  );
  const frameStale = params.frameAgeS > DEFAULT_SSM_PARAMS.maxFrameAgeS;
  const ssmMarginM = frameStale ? null : params.separationM - ssmCurrent.sPM;
  const vSsmCapMps = frameStale
    ? 0.0
    : ssmMaxRobotSpeed(params.separationM, DEFAULT_SSM_PARAMS, params.frameAgeS);
  const vSsmRoundTripErr = frameStale
    ? null
    : Math.abs(
        ssmMaxRobotSpeed(ssmCurrent.sPM, DEFAULT_SSM_PARAMS, params.frameAgeS) -
          params.vRobotMps,
      );
  const vPflCapMps = Math.max(0.0, impact.maxAllowedRelSpeedMps - params.vHumanTowardMps);
  const brakeDrop = diagnoseBrakeDrop(params.brakeDelayMs / 1000, params.mRKg);

  // Build real 100 Hz braking curves for SVG #3.
  const wallXM = Math.max(0.35, params.separationM);
  const vCurve = Math.max(0.2, params.vRobotMps);
  const maxSimTicks = Math.min(400, Math.ceil((wallXM / Math.max(0.15, vCurve)) * 120) + 80);

  const actualDecel = params.degradedDecel ? 1.5 : 5.0;
  const unprotected = simulateMode(
    params,
    wallXM,
    vCurve,
    vCurve,
    actualDecel,
    false,
    false,
    false,
    maxSimTicks,
    'live_comparison',
    'unprotected',
  );
  const pflOnly = simulateMode(
    params,
    wallXM,
    Math.min(vCurve, impact.maxAllowedRelSpeedMps),
    vCurve,
    actualDecel,
    false,
    true,
    false,
    maxSimTicks,
    'live_comparison',
    'pfl_only',
  );
  const ssmPfl = simulateMode(
    params,
    wallXM,
    vCurve,
    vCurve,
    actualDecel,
    true,
    true,
    true,
    maxSimTicks,
    'live_comparison',
    'ssm_and_pfl',
  );

  // Nominal 5.0 vs degraded 1.5 m/s^2 emergency braking reference curves (matching decel_fault).
  const decelWallXM = params.preset === 'decel_fault' ? 0.5 : wallXM;
  const decelInitV = params.preset === 'decel_fault' ? 0.8 : vCurve;
  const nominalDecel = simulateMode(
    {...params, frameAgeS: 0.0},
    decelWallXM,
    decelInitV,
    decelInitV,
    5.0,
    true,
    false,
    true,
    120,
    'decel_fault',
    'nominal_decel',
  );
  const degradedDecel = simulateMode(
    {...params, frameAgeS: 0.0},
    decelWallXM,
    decelInitV,
    decelInitV,
    1.5,
    true,
    false,
    true,
    120,
    'decel_fault',
    'degraded_decel',
  );
  const decelDistanceRatio =
    nominalDecel.summary.brakingDistanceM > 0
      ? degradedDecel.summary.brakingDistanceM / nominalDecel.summary.brakingDistanceM
      : null;

  return {
    mHKg,
    kRNPerM,
    kEffNPerM,
    effectiveAreaM2,
    impact,
    ssmNominal,
    ssmCurrent,
    frameStale,
    ssmMarginM,
    vSsmCapMps,
    vSsmRoundTripErr,
    vPflCapMps,
    brakeDrop,
    braking: {
      wallXM,
      unprotectedPts: unprotected.pts,
      pflOnlyPts: pflOnly.pts,
      ssmPflPts: ssmPfl.pts,
      nominalDecelPts: nominalDecel.pts,
      degradedDecelPts: degradedDecel.pts,
      unprotectedSummary: unprotected.summary,
      pflOnlySummary: pflOnly.summary,
      ssmPflSummary: ssmPfl.summary,
      nominalDecelSummary: nominalDecel.summary,
      degradedDecelSummary: degradedDecel.summary,
      decelDistanceRatio,
    },
  };
}

// Reference benchmark tables computed live from the exact 1:1 simulator.
export interface SandboxReferenceData {
  readonly clampingCases: ReturnType<typeof runClampingVsTransient>['cases'];
  readonly sensitivity: ReturnType<typeof runSensitivity>;
  readonly overspeedModes: ReturnType<typeof runOverspeedCollision>['payload']['modes'];
  readonly decelFault: ReturnType<typeof runDecelFault>['payload'];
}

export function computeSandboxReferenceData(): SandboxReferenceData {
  return {
    clampingCases: runClampingVsTransient().cases,
    sensitivity: runSensitivity(),
    overspeedModes: runOverspeedCollision().payload.modes,
    decelFault: runDecelFault().payload,
  };
}

// Live interactive 100 Hz E-Stop & strict-bool-reset micro-drill.
export interface EstopDrillState {
  readonly sim: SafetyEnvelopeSimulator;
  readonly lastTick: SimTick | null;
  readonly throttledBypassGapS: number | null;
  readonly events: readonly string[];
}

export function createInitialEstopDrill(mRKg = 4.0, brakeDelayMs = 40): EstopDrillState {
  const sim = new SafetyEnvelopeSimulator(
    {
      enforceSsm: true,
      enforcePflCap: false,
      brakeDelayS: brakeDelayMs / 1000,
      mRKg,
    },
    {initialRobotXM: 0.0, initialHumanXM: 3.0},
  );
  // Warm up 51 ticks (t=0.00..0.50 s) so tick 50 is the last accepted cruise command.
  let last: SimTick | null = null;
  for (let i = 0; i < 51; i++) {
    last = sim.step(0.6, 0.0, 0.0);
  }
  return {
    sim,
    lastTick: last,
    throttledBypassGapS: null,
    events: ['READY'],
  };
}

export const INVALID_ACK_SAMPLES: readonly {readonly label: string; readonly value: unknown}[] = [
  {label: 'false', value: false},
  {label: '0', value: 0},
  {label: '1', value: 1},
  {label: '"true"', value: 'true'},
  {label: '"false"', value: 'false'},
  {label: 'null', value: null},
  {label: '[true]', value: [true]},
];
