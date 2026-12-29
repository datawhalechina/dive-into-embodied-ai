/**
 * Pure TypeScript 2D Linear Inverted Pendulum Model (LIPM) + Capture Point
 * push-recovery simulation core.
 *
 * Mirrors codes/practices/humanoid/lipm-capture-point-sandbox/{lipm,controller,simulation}.py
 * with zero external physics dependencies.
 *
 * Right-handed coordinate frame:
 *   +x: forward (sagittal plane)
 *   +y: left    (coronal / lateral plane)
 *   +z: up      (gravity g = [0, 0, -g]^T)
 */

export const GRAVITY = 9.81;
export const DEFAULT_DT_S = 0.005;
export const DEFAULT_FALL_TILT_RAD = Math.PI / 4;

export type RobotPresetId = 'g1_scale' | 'microduck_scale';
export type ControlMode = 'ankle' | 'hip_cmp' | 'stepping';
export type StanceMode = 'single' | 'double';
export type FootSide = 'left' | 'right';
export type CardinalDirection = '+x' | '-x' | '+y' | '-y';
export type ActiveStrategy = 'ankle' | 'hip_cmp' | 'stepping';
export type FallReason = 'tilt_exceeded' | 'friction_slip' | 'not_settled';

export type ScenarioPresetId =
  | 'g1_ankle_fwd_ok'
  | 'g1_ankle_fwd_fail'
  | 'g1_ankle_bwd_fail'
  | 'g1_cmp_fwd_ok'
  | 'g1_step1_fwd_ok'
  | 'g1_step2_fwd_ok'
  | 'g1_step3_fwd_fail'
  | 'g1_single_lat_step'
  | 'g1_force_pulse_ok'
  | 'g1_low_mu_violation'
  | 'microduck_bwd_fail'
  | 'microduck_step_ok'
  | 'microduck_hopf_80ms';

export interface RobotParams {
  readonly name: RobotPresetId;
  readonly zC: number;
  readonly mass: number;
  readonly footXMin: number;
  readonly footXMax: number;
  readonly footYHalf: number;
  readonly maxAngularMomentumRateY: number;
  readonly maxAngularMomentumRateX: number;
  readonly maxAngularMomentumY: number;
  readonly maxAngularMomentumX: number;
  readonly nominalStepWidth: number;
  readonly minStepWidth: number;
  readonly maxStepLength: number;
  readonly maxStepWidth: number;
  readonly stepDuration: number;
  readonly frictionCoeff: number;
}

export const ROBOT_PRESETS: Record<RobotPresetId, RobotParams> = {
  // z_c=0.78 m cited from docs/practices/humanoid/balance-control/placeholder.md;
  // all other parameters are idealized illustrative example values.
  g1_scale: {
    name: 'g1_scale',
    zC: 0.78,
    mass: 35.0,
    footXMin: -0.07,
    footXMax: 0.13,
    footYHalf: 0.045,
    maxAngularMomentumRateY: 60.0,
    maxAngularMomentumRateX: 35.0,
    maxAngularMomentumY: 12.0,
    maxAngularMomentumX: 7.0,
    nominalStepWidth: 0.18,
    minStepWidth: 0.12,
    maxStepLength: 0.45,
    maxStepWidth: 0.4,
    stepDuration: 0.3,
    frictionCoeff: 0.7,
  },
  // z_c=0.115 m cited from docs/practices/humanoid/balance-control/placeholder.md;
  // foot_x_min=-0.020 m cited from microduck_velocity_env_cfg.py:858 (20 mm heel);
  // all other parameters are idealized illustrative example values.
  microduck_scale: {
    name: 'microduck_scale',
    zC: 0.115,
    mass: 0.85,
    footXMin: -0.02,
    footXMax: 0.035,
    footYHalf: 0.022,
    maxAngularMomentumRateY: 0.2,
    maxAngularMomentumRateX: 0.12,
    maxAngularMomentumY: 0.02,
    maxAngularMomentumX: 0.012,
    nominalStepWidth: 0.06,
    minStepWidth: 0.04,
    maxStepLength: 0.09,
    maxStepWidth: 0.12,
    stepDuration: 0.16,
    frictionCoeff: 0.7,
  },
};

export interface LipmState {
  readonly x: number;
  readonly y: number;
  readonly dx: number;
  readonly dy: number;
  readonly lX: number;
  readonly lY: number;
}

export interface SupportRect {
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
}

export interface ControllerState {
  readonly stanceFootX: number;
  readonly stanceFootY: number;
  readonly stanceSide: FootSide;
  readonly doubleSupport: boolean;
  readonly otherFootX: number;
  readonly otherFootY: number;
  readonly inSwing: boolean;
  readonly swingTicksElapsed: number;
  readonly swingTicksTotal: number;
  readonly swingCopX: number;
  readonly swingCopY: number;
  readonly swingStartX: number;
  readonly swingStartY: number;
  readonly swingSide: FootSide;
  readonly targetFootX: number;
  readonly targetFootY: number;
  readonly stepsTaken: number;
}

export interface ControllerCommand {
  readonly copX: number;
  readonly copY: number;
  readonly lDotX: number;
  readonly lDotY: number;
  readonly cmpX: number;
  readonly cmpY: number;
  readonly activeStrategy: ActiveStrategy;
  readonly stepTriggered: boolean;
  /** Stance foot coordinates captured BEFORE touchdown switches stance (fixes 1-tick step-width = 0). */
  readonly plannedStanceX: number;
  readonly plannedStanceY: number;
  readonly plannedTargetX: number;
  readonly plannedTargetY: number;
  readonly nextState: ControllerState;
}

export interface PushSpec {
  readonly tStart: number;
  readonly durationS: number;
  readonly dvMag: number;
  readonly angleDeg: number;
}

export interface PlaygroundConfig {
  readonly robot: RobotPresetId;
  readonly mode: ControlMode;
  readonly stanceMode: StanceMode;
  readonly zC: number;
  readonly pushDv: number;
  readonly pushAngleDeg: number;
  readonly pushDurationS: number;
  readonly pushStartS: number;
  readonly maxStepLength: number;
  readonly maxSteps: number;
  readonly observationDelayS: number;
  readonly dcmGain: number;
  readonly frictionCoeff: number;
  readonly slipCausesFall: boolean;
  readonly simDurationS: number;
  readonly dtS: number;
}

export interface TrajectoryPoint {
  readonly tick: number;
  readonly t: number;
  readonly x: number;
  readonly y: number;
  readonly dx: number;
  readonly dy: number;
  readonly xiX: number;
  readonly xiY: number;
  readonly copX: number;
  readonly copY: number;
  readonly cmpX: number;
  readonly cmpY: number;
  readonly lX: number;
  readonly lY: number;
  readonly lDotX: number;
  readonly lDotY: number;
  readonly grfX: number;
  readonly grfY: number;
  readonly grfZ: number;
  readonly fT: number;
  readonly frictionUtil: number;
  readonly frictionViolated: boolean;
  readonly stanceX: number;
  readonly stanceY: number;
  readonly stanceSide: FootSide;
  readonly doubleSupport: boolean;
  readonly otherFootX: number;
  readonly otherFootY: number;
  readonly inSwing: boolean;
  readonly swingProgress: number;
  readonly swingStartX: number;
  readonly swingStartY: number;
  readonly swingSide: FootSide;
  readonly targetFootX: number;
  readonly targetFootY: number;
  readonly hasPlannedTarget: boolean;
  readonly stepsTaken: number;
  readonly strategy: ActiveStrategy;
  readonly stepTriggered: boolean;
  readonly extForceX: number;
  readonly extForceY: number;
  readonly impulseApplied: boolean;
}

export interface FootprintRecord {
  readonly tick: number;
  readonly x: number;
  readonly y: number;
  readonly side: FootSide;
}

export interface ClosedFormSummary {
  readonly omega0: number;
  readonly timeConstantS: number;
  readonly fallRadiusM: number;
  readonly frictionRadiusM: number;
  readonly hopfCritDelayS: number | null;
  readonly hopfUnstable: boolean;
  readonly primaryAxis: 'x' | 'y';
  readonly isCardinal: boolean;
  readonly cardinalDir: CardinalDirection;
  readonly supportEdgeSingleM: number;
  readonly supportEdgeActiveM: number;
  readonly usesDoubleSupportLateralMargin: boolean;
  readonly critDvZeroDelayMps: number;
  readonly critDvDelayedMps: number;
  readonly critDvSingleRefMps: number;
  readonly critDcmActiveM: number;
  readonly critDvAnkleMps: number;
  readonly critDvCmpMps: number;
  readonly critDvInfStepMps: number;
}

export interface SimulationResult {
  readonly params: RobotParams;
  readonly recovered: boolean;
  readonly fallen: boolean;
  readonly fallReason: FallReason | null;
  readonly fallTimeS: number | null;
  readonly stepsTaken: number;
  readonly delaySteps: number;
  readonly maxComOffsetM: number;
  readonly maxDcmOffsetM: number;
  readonly maxAngularMomentumX: number;
  readonly maxAngularMomentumY: number;
  readonly maxAngularMomentumRateX: number;
  readonly maxAngularMomentumRateY: number;
  readonly maxFrictionUtilization: number;
  readonly frictionViolated: boolean;
  readonly frictionViolationCount: number;
  readonly minStepWidthObservedM: number | null;
  readonly strategiesUsed: readonly ActiveStrategy[];
  readonly recoveryTimeS: number | null;
  readonly ticks: number;
  readonly trajectory: readonly TrajectoryPoint[];
  readonly footprints: readonly FootprintRecord[];
  readonly bounds: ClosedFormSummary;
}

export interface ScenarioPresetDef {
  readonly id: ScenarioPresetId;
  readonly config: PlaygroundConfig;
}

export const SCENARIO_ORDER: readonly ScenarioPresetId[] = [
  'g1_ankle_fwd_ok',
  'g1_ankle_fwd_fail',
  'g1_ankle_bwd_fail',
  'g1_cmp_fwd_ok',
  'g1_step1_fwd_ok',
  'g1_step2_fwd_ok',
  'g1_step3_fwd_fail',
  'g1_single_lat_step',
  'g1_force_pulse_ok',
  'g1_low_mu_violation',
  'microduck_bwd_fail',
  'microduck_step_ok',
  'microduck_hopf_80ms',
];

function makeConfig(
  robot: RobotPresetId,
  overrides: Partial<PlaygroundConfig>,
): PlaygroundConfig {
  const base = ROBOT_PRESETS[robot];
  return {
    robot,
    mode: 'ankle',
    stanceMode: 'single',
    zC: base.zC,
    pushDv: 0.4,
    pushAngleDeg: 0,
    pushDurationS: 0,
    pushStartS: 0.05,
    maxStepLength: base.maxStepLength,
    maxSteps: 2,
    observationDelayS: 0,
    dcmGain: 1.5,
    frictionCoeff: base.frictionCoeff,
    slipCausesFall: false,
    simDurationS: robot === 'microduck_scale' ? 2.2 : 3.5,
    dtS: DEFAULT_DT_S,
    ...overrides,
  };
}

export const SCENARIO_PRESETS: Record<ScenarioPresetId, ScenarioPresetDef> = {
  g1_ankle_fwd_ok: {
    id: 'g1_ankle_fwd_ok',
    config: makeConfig('g1_scale', {
      mode: 'ankle',
      stanceMode: 'single',
      pushDv: 0.4,
      pushAngleDeg: 0,
      simDurationS: 3.0,
    }),
  },
  g1_ankle_fwd_fail: {
    id: 'g1_ankle_fwd_fail',
    config: makeConfig('g1_scale', {
      mode: 'ankle',
      stanceMode: 'single',
      pushDv: 0.5,
      pushAngleDeg: 0,
      simDurationS: 3.0,
    }),
  },
  g1_ankle_bwd_fail: {
    id: 'g1_ankle_bwd_fail',
    config: makeConfig('g1_scale', {
      mode: 'ankle',
      stanceMode: 'single',
      pushDv: 0.28,
      pushAngleDeg: 180,
      simDurationS: 3.0,
    }),
  },
  g1_cmp_fwd_ok: {
    id: 'g1_cmp_fwd_ok',
    config: makeConfig('g1_scale', {
      mode: 'hip_cmp',
      stanceMode: 'single',
      pushDv: 0.7,
      pushAngleDeg: 0,
      simDurationS: 3.5,
    }),
  },
  g1_step1_fwd_ok: {
    id: 'g1_step1_fwd_ok',
    config: makeConfig('g1_scale', {
      mode: 'stepping',
      stanceMode: 'double',
      pushDv: 0.95,
      pushAngleDeg: 0,
      maxSteps: 1,
      simDurationS: 4.0,
    }),
  },
  g1_step2_fwd_ok: {
    id: 'g1_step2_fwd_ok',
    config: makeConfig('g1_scale', {
      mode: 'stepping',
      stanceMode: 'double',
      pushDv: 1.15,
      pushAngleDeg: 0,
      maxSteps: 2,
      simDurationS: 4.0,
    }),
  },
  g1_step3_fwd_fail: {
    id: 'g1_step3_fwd_fail',
    config: makeConfig('g1_scale', {
      mode: 'stepping',
      stanceMode: 'double',
      pushDv: 1.4,
      pushAngleDeg: 0,
      maxSteps: 3,
      simDurationS: 4.0,
    }),
  },
  g1_single_lat_step: {
    id: 'g1_single_lat_step',
    config: makeConfig('g1_scale', {
      mode: 'stepping',
      stanceMode: 'single',
      pushDv: 0.55,
      pushAngleDeg: 90,
      maxSteps: 2,
      simDurationS: 4.0,
    }),
  },
  g1_force_pulse_ok: {
    id: 'g1_force_pulse_ok',
    config: makeConfig('g1_scale', {
      mode: 'stepping',
      stanceMode: 'double',
      pushDv: 0.9,
      pushAngleDeg: 0,
      pushDurationS: 0.05,
      maxSteps: 2,
      simDurationS: 4.0,
    }),
  },
  g1_low_mu_violation: {
    id: 'g1_low_mu_violation',
    config: makeConfig('g1_scale', {
      mode: 'ankle',
      stanceMode: 'single',
      pushDv: 0.4,
      pushAngleDeg: 0,
      frictionCoeff: 0.15,
      slipCausesFall: false,
      simDurationS: 3.0,
    }),
  },
  microduck_bwd_fail: {
    id: 'microduck_bwd_fail',
    config: makeConfig('microduck_scale', {
      mode: 'ankle',
      stanceMode: 'single',
      pushDv: 0.22,
      pushAngleDeg: 180,
      simDurationS: 2.0,
    }),
  },
  microduck_step_ok: {
    id: 'microduck_step_ok',
    config: makeConfig('microduck_scale', {
      mode: 'stepping',
      stanceMode: 'double',
      pushDv: 0.45,
      pushAngleDeg: 0,
      maxSteps: 2,
      simDurationS: 2.5,
    }),
  },
  microduck_hopf_80ms: {
    id: 'microduck_hopf_80ms',
    config: makeConfig('microduck_scale', {
      mode: 'ankle',
      stanceMode: 'single',
      pushDv: 0.05,
      pushAngleDeg: 0,
      observationDelayS: 0.08,
      dcmGain: 1.5,
      pushStartS: 0.05,
      simDurationS: 2.0,
    }),
  },
};

export function createPresetConfig(id: ScenarioPresetId): PlaygroundConfig {
  return {...SCENARIO_PRESETS[id].config};
}

export function buildEffectiveParams(config: PlaygroundConfig): RobotParams {
  const base = ROBOT_PRESETS[config.robot];
  return {
    ...base,
    zC: Math.max(0.05, config.zC),
    maxStepLength: Math.max(0.02, config.maxStepLength),
    frictionCoeff: Math.max(0.02, config.frictionCoeff),
  };
}

export function switchRobotConfig(
  current: PlaygroundConfig,
  nextRobot: RobotPresetId,
): PlaygroundConfig {
  const nextBase = ROBOT_PRESETS[nextRobot];
  const scaleRatio = nextBase.zC / ROBOT_PRESETS[current.robot].zC;
  return {
    ...current,
    robot: nextRobot,
    zC: nextBase.zC,
    maxStepLength: nextBase.maxStepLength,
    frictionCoeff: nextBase.frictionCoeff,
    pushDv: Number(Math.min(1.6, Math.max(0, current.pushDv * Math.sqrt(scaleRatio))).toFixed(2)),
    simDurationS: nextRobot === 'microduck_scale' ? 2.5 : 3.5,
  };
}

export function computeOmega0(zC: number, g: number = GRAVITY): number {
  return Math.sqrt(g / zC);
}

export function computeDcm(pos: number, vel: number, omega0: number): number {
  return pos + vel / omega0;
}

export function computeCmp(
  copX: number,
  copY: number,
  lDotX: number,
  lDotY: number,
  mass: number,
  g: number = GRAVITY,
): readonly [number, number] {
  const mg = mass * g;
  return [copX + lDotY / mg, copY - lDotX / mg];
}

export function effectivePivot(
  cmpX: number,
  cmpY: number,
  forceExtX: number,
  forceExtY: number,
  mass: number,
  omega0: number,
): readonly [number, number] {
  const denom = mass * omega0 * omega0;
  return [cmpX - forceExtX / denom, cmpY - forceExtY / denom];
}

function zoh1d(
  pos: number,
  vel: number,
  pivot: number,
  omega0: number,
  dt: number,
): readonly [number, number] {
  const wdt = omega0 * dt;
  const ch = Math.cosh(wdt);
  const sh = Math.sinh(wdt);
  const rel = pos - pivot;
  return [
    pivot + ch * rel + (sh / omega0) * vel,
    omega0 * sh * rel + ch * vel,
  ];
}

export function stepZoh(
  state: LipmState,
  copX: number,
  copY: number,
  params: RobotParams,
  dt: number,
  lDotX: number,
  lDotY: number,
  forceExtX: number,
  forceExtY: number,
  g: number = GRAVITY,
): LipmState {
  if (dt <= 0) return state;
  const omega0 = computeOmega0(params.zC, g);
  const [cmpX, cmpY] = computeCmp(copX, copY, lDotX, lDotY, params.mass, g);
  const [peffX, peffY] = effectivePivot(
    cmpX,
    cmpY,
    forceExtX,
    forceExtY,
    params.mass,
    omega0,
  );
  const [nextX, nextDx] = zoh1d(state.x, state.dx, peffX, omega0, dt);
  const [nextY, nextDy] = zoh1d(state.y, state.dy, peffY, omega0, dt);
  return {
    x: nextX,
    y: nextY,
    dx: nextDx,
    dy: nextDy,
    lX: state.lX + lDotX * dt,
    lY: state.lY + lDotY * dt,
  };
}

export function clamp(value: number, lo: number, hi: number): number {
  return Math.min(Math.max(value, lo), hi);
}

export function clampCopToRect(
  copX: number,
  copY: number,
  rect: SupportRect,
): readonly [number, number] {
  return [clamp(copX, rect.xMin, rect.xMax), clamp(copY, rect.yMin, rect.yMax)];
}

export function isInRect(
  x: number,
  y: number,
  rect: SupportRect,
  tol = 1e-9,
): boolean {
  return (
    x >= rect.xMin - tol &&
    x <= rect.xMax + tol &&
    y >= rect.yMin - tol &&
    y <= rect.yMax + tol
  );
}

export function supportRectForState(
  ctrl: ControllerState,
  params: RobotParams,
): SupportRect {
  if (ctrl.doubleSupport && !ctrl.inSwing) {
    return {
      xMin: Math.min(ctrl.stanceFootX, ctrl.otherFootX) + params.footXMin,
      xMax: Math.max(ctrl.stanceFootX, ctrl.otherFootX) + params.footXMax,
      yMin: Math.min(ctrl.stanceFootY, ctrl.otherFootY) - params.footYHalf,
      yMax: Math.max(ctrl.stanceFootY, ctrl.otherFootY) + params.footYHalf,
    };
  }
  return {
    xMin: ctrl.stanceFootX + params.footXMin,
    xMax: ctrl.stanceFootX + params.footXMax,
    yMin: ctrl.stanceFootY - params.footYHalf,
    yMax: ctrl.stanceFootY + params.footYHalf,
  };
}

export function groundReactionForce(
  state: LipmState,
  cmpX: number,
  cmpY: number,
  params: RobotParams,
  g: number = GRAVITY,
): readonly [number, number, number] {
  const k = (params.mass * g) / params.zC;
  return [k * (state.x - cmpX), k * (state.y - cmpY), params.mass * g];
}

export function checkFrictionCone(
  grfX: number,
  grfY: number,
  grfZ: number,
  mu: number,
  tol = 1e-12,
): readonly [boolean, number, number] {
  const fT = Math.hypot(grfX, grfY);
  const fLimit = mu * grfZ;
  const utilization = fLimit > 0 ? fT / fLimit : Number.POSITIVE_INFINITY;
  return [fT > fLimit + tol, fT, utilization];
}

export function cmpOffsetXMax(params: RobotParams): number {
  return params.maxAngularMomentumRateY / (params.mass * GRAVITY);
}

export function cmpOffsetYMax(params: RobotParams): number {
  return params.maxAngularMomentumRateX / (params.mass * GRAVITY);
}

export function angularMomentumDurationY(params: RobotParams): number {
  if (params.maxAngularMomentumRateY <= 0) return 0;
  return params.maxAngularMomentumY / params.maxAngularMomentumRateY;
}

export function angularMomentumDurationX(params: RobotParams): number {
  if (params.maxAngularMomentumRateX <= 0) return 0;
  return params.maxAngularMomentumX / params.maxAngularMomentumRateX;
}

function axisBounds(
  params: RobotParams,
  direction: CardinalDirection,
  stanceMode: StanceMode,
): {
  edgeSingle: number;
  edgeActive: number;
  cmpOffsetMax: number;
  tL: number;
  maxReach: number;
} {
  if (direction === '+x') {
    return {
      edgeSingle: params.footXMax,
      edgeActive: params.footXMax,
      cmpOffsetMax: cmpOffsetXMax(params),
      tL: angularMomentumDurationY(params),
      maxReach: params.maxStepLength,
    };
  }
  if (direction === '-x') {
    return {
      edgeSingle: Math.abs(params.footXMin),
      edgeActive: Math.abs(params.footXMin),
      cmpOffsetMax: cmpOffsetXMax(params),
      tL: angularMomentumDurationY(params),
      maxReach: params.maxStepLength,
    };
  }
  const doubleLatEdge = 0.5 * params.nominalStepWidth + params.footYHalf;
  return {
    edgeSingle: params.footYHalf,
    edgeActive: stanceMode === 'double' ? doubleLatEdge : params.footYHalf,
    cmpOffsetMax: cmpOffsetYMax(params),
    tL: angularMomentumDurationX(params),
    maxReach: params.maxStepWidth,
  };
}

export function computeHopfCriticalDelay(
  omega0: number,
  dcmGain: number,
): number | null {
  if (dcmGain <= 0 || omega0 <= 0) return null;
  const a = 1 + dcmGain;
  const denom = Math.sqrt(a * a - 1);
  if (denom <= 0) return null;
  return Math.acos(1 / a) / denom / omega0;
}

export function criticalDcmForMode(
  params: RobotParams,
  mode: ControlMode,
  direction: CardinalDirection,
  nSteps: number,
  delayS: number,
  stanceMode: StanceMode,
): number {
  const omega0 = computeOmega0(params.zC);
  const {edgeActive, cmpOffsetMax, tL, maxReach} = axisBounds(
    params,
    direction,
    stanceMode,
  );
  const delayFactor = Math.exp(-omega0 * Math.max(0, delayS));
  if (mode === 'ankle') {
    return edgeActive * delayFactor;
  }
  if (mode === 'hip_cmp') {
    const base = edgeActive + cmpOffsetMax * (1 - Math.exp(-omega0 * tL));
    return base * delayFactor;
  }
  const decay = Math.exp(-omega0 * params.stepDuration);
  let geom = 0;
  for (let k = 1; k <= Math.max(0, nSteps); k++) {
    geom += Math.pow(decay, k);
  }
  return (edgeActive + maxReach * geom) * delayFactor;
}

export function criticalDcmInfStep(
  params: RobotParams,
  direction: CardinalDirection,
  stanceMode: StanceMode,
): number {
  const omega0 = computeOmega0(params.zC);
  const {edgeActive, maxReach} = axisBounds(params, direction, stanceMode);
  const growth = Math.exp(omega0 * params.stepDuration);
  return edgeActive + maxReach / (growth - 1);
}

function obliqueRayDcmBound(
  params: RobotParams,
  mode: ControlMode,
  ux: number,
  uy: number,
  nSteps: number,
  delayS: number,
  stanceMode: StanceMode,
): {active: number; singleRef: number} {
  const omega0 = computeOmega0(params.zC);
  const delayFactor = Math.exp(-omega0 * Math.max(0, delayS));
  const decay = Math.exp(-omega0 * params.stepDuration);
  let geom = 0;
  for (let k = 1; k <= Math.max(0, nSteps); k++) {
    geom += Math.pow(decay, k);
  }
  const xDir: CardinalDirection = ux >= 0 ? '+x' : '-x';
  const yDir: CardinalDirection = uy >= 0 ? '+y' : '-y';

  const axisCap = (dir: CardinalDirection, useDouble: boolean): number => {
    const b = axisBounds(params, dir, useDouble ? stanceMode : 'single');
    if (mode === 'ankle') return b.edgeActive;
    if (mode === 'hip_cmp') {
      return b.edgeActive + b.cmpOffsetMax * (1 - Math.exp(-omega0 * b.tL));
    }
    return b.edgeActive + b.maxReach * geom;
  };

  const rxActive = Math.abs(ux) > 1e-9 ? axisCap(xDir, true) / Math.abs(ux) : Infinity;
  const ryActive = Math.abs(uy) > 1e-9 ? axisCap(yDir, true) / Math.abs(uy) : Infinity;
  const rxSingle = Math.abs(ux) > 1e-9 ? axisCap(xDir, false) / Math.abs(ux) : Infinity;
  const rySingle = Math.abs(uy) > 1e-9 ? axisCap(yDir, false) / Math.abs(uy) : Infinity;
  return {
    active: Math.min(rxActive, ryActive) * delayFactor,
    singleRef: Math.min(rxSingle, rySingle) * delayFactor,
  };
}

export function computeClosedFormSummary(
  params: RobotParams,
  config: PlaygroundConfig,
): ClosedFormSummary {
  const omega0 = computeOmega0(params.zC);
  const rad = (config.pushAngleDeg * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const normAngle = ((config.pushAngleDeg % 360) + 360) % 360;
  const isCardinal =
    Math.abs(normAngle - 0) < 0.5 ||
    Math.abs(normAngle - 90) < 0.5 ||
    Math.abs(normAngle - 180) < 0.5 ||
    Math.abs(normAngle - 270) < 0.5 ||
    Math.abs(normAngle - 360) < 0.5;
  const primaryAxis: 'x' | 'y' = Math.abs(uy) > Math.abs(ux) ? 'y' : 'x';
  const cardinalDir: CardinalDirection =
    primaryAxis === 'x' ? (ux >= 0 ? '+x' : '-x') : uy >= 0 ? '+y' : '-y';

  const hopfCritDelayS = computeHopfCriticalDelay(omega0, config.dcmGain);
  const hopfUnstable =
    hopfCritDelayS !== null && config.observationDelayS >= hopfCritDelayS;

  const activeBounds = obliqueRayDcmBound(
    params,
    config.mode,
    ux,
    uy,
    config.maxSteps,
    config.observationDelayS,
    config.stanceMode,
  );
  const zeroDelayBounds = obliqueRayDcmBound(
    params,
    config.mode,
    ux,
    uy,
    config.maxSteps,
    0,
    config.stanceMode,
  );
  const ankleBounds = obliqueRayDcmBound(
    params,
    'ankle',
    ux,
    uy,
    0,
    config.observationDelayS,
    config.stanceMode,
  );
  const cmpBounds = obliqueRayDcmBound(
    params,
    'hip_cmp',
    ux,
    uy,
    0,
    config.observationDelayS,
    config.stanceMode,
  );
  const dirInfo = axisBounds(params, cardinalDir, config.stanceMode);

  return {
    omega0,
    timeConstantS: 1 / omega0,
    fallRadiusM: params.zC * Math.tan(DEFAULT_FALL_TILT_RAD),
    frictionRadiusM: params.frictionCoeff * params.zC,
    hopfCritDelayS,
    hopfUnstable,
    primaryAxis,
    isCardinal,
    cardinalDir,
    supportEdgeSingleM: dirInfo.edgeSingle,
    supportEdgeActiveM: dirInfo.edgeActive,
    usesDoubleSupportLateralMargin:
      config.stanceMode === 'double' && primaryAxis === 'y',
    critDvZeroDelayMps: omega0 * zeroDelayBounds.active,
    critDvDelayedMps: omega0 * activeBounds.active,
    critDvSingleRefMps: omega0 * activeBounds.singleRef,
    critDcmActiveM: activeBounds.active,
    critDvAnkleMps: omega0 * ankleBounds.active,
    critDvCmpMps: omega0 * cmpBounds.active,
    critDvInfStepMps:
      omega0 * criticalDcmInfStep(params, cardinalDir, config.stanceMode),
  };
}

function clampAngularMomentumRate(
  lDotDes: number,
  lCurr: number,
  lDotMax: number,
  lMax: number,
  dt: number,
): number {
  if (lDotMax <= 0 || lMax <= 0) return 0;
  let rate = clamp(lDotDes, -lDotMax, lDotMax);
  if (dt > 0) {
    const upper = (lMax - lCurr) / dt;
    const lower = (-lMax - lCurr) / dt;
    if (lower > upper) return 0;
    rate = clamp(rate, lower, upper);
  }
  return rate;
}

function computeCmpAxis(
  xi: number,
  cop: number,
  copMin: number,
  copMax: number,
  copDes: number,
  lCurr: number,
  lDotMax: number,
  lMax: number,
  mass: number,
  dt: number,
  signToLDot: number,
): number {
  const mg = mass * GRAVITY;
  if (xi > copMax) {
    return clampAngularMomentumRate(signToLDot * lDotMax, lCurr, lDotMax, lMax, dt);
  }
  if (xi < copMin) {
    return clampAngularMomentumRate(-signToLDot * lDotMax, lCurr, lDotMax, lMax, dt);
  }
  const residual = copDes - cop;
  if (Math.abs(residual) > 1e-12) {
    return clampAngularMomentumRate(signToLDot * mg * residual, lCurr, lDotMax, lMax, dt);
  }
  // Smoothly unwind angular momentum using <= 40% of remaining CoP margin.
  if (Math.abs(lCurr) > 1e-12 && xi > copMin && xi < copMax) {
    const safeMargin =
      signToLDot * lCurr > 0 ? 0.4 * (xi - copMin) : 0.4 * (copMax - xi);
    const unwindDp = Math.min((Math.abs(lCurr) * 5.0) / mg, safeMargin);
    return clampAngularMomentumRate(-signToLDot * mg * unwindDp, lCurr, lDotMax, lMax, dt);
  }
  return 0;
}

export function computeOptimalFootPlacement(
  xiX: number,
  xiY: number,
  stanceX: number,
  stanceY: number,
  swingSide: FootSide,
  params: RobotParams,
  swingDuration: number,
): readonly [number, number, number, number] {
  const omega0 = computeOmega0(params.zC);
  const growth = Math.exp(omega0 * swingDuration);

  const xMin = stanceX + params.footXMin;
  const xMax = stanceX + params.footXMax;
  const copX = clamp(xiX, xMin, xMax);
  const xiXTd = copX + (xiX - copX) * growth;
  const targetX = clamp(
    xiXTd,
    stanceX - params.maxStepLength,
    stanceX + params.maxStepLength,
  );

  const swingSign = swingSide === 'left' ? 1 : -1;
  const yReachMin =
    swingSide === 'left'
      ? stanceY + params.minStepWidth
      : stanceY - params.maxStepWidth;
  const yReachMax =
    swingSide === 'left'
      ? stanceY + params.maxStepWidth
      : stanceY - params.minStepWidth;

  const yNomNext = stanceY + swingSign * params.nominalStepWidth;
  const copYDes =
    growth > 1 ? (yNomNext - xiY * growth) / (1 - growth) : xiY;
  const copY = clamp(
    copYDes,
    stanceY - params.footYHalf,
    stanceY + params.footYHalf,
  );
  const xiYTd = copY + (xiY - copY) * growth;
  const targetY = clamp(xiYTd, yReachMin, yReachMax);

  return [copX, copY, targetX, targetY];
}

function selectInitialStanceAndSwing(
  ctrl: ControllerState,
  xiY: number,
): {
  stX: number;
  stY: number;
  stSide: FootSide;
  swingSide: FootSide;
  swingStartX: number;
  swingStartY: number;
} {
  if (!ctrl.doubleSupport) {
    const swingSide: FootSide = ctrl.stanceSide === 'right' ? 'left' : 'right';
    return {
      stX: ctrl.stanceFootX,
      stY: ctrl.stanceFootY,
      stSide: ctrl.stanceSide,
      swingSide,
      swingStartX: ctrl.otherFootX,
      swingStartY: ctrl.otherFootY,
    };
  }
  const leftY =
    ctrl.stanceSide === 'right' ? ctrl.otherFootY : ctrl.stanceFootY;
  const rightY =
    ctrl.stanceSide === 'right' ? ctrl.stanceFootY : ctrl.otherFootY;
  const leftX =
    ctrl.stanceSide === 'right' ? ctrl.otherFootX : ctrl.stanceFootX;
  const rightX =
    ctrl.stanceSide === 'right' ? ctrl.stanceFootX : ctrl.otherFootX;

  if (xiY < -1e-9) {
    return {
      stX: leftX,
      stY: leftY,
      stSide: 'left',
      swingSide: 'right',
      swingStartX: rightX,
      swingStartY: rightY,
    };
  }
  return {
    stX: rightX,
    stY: rightY,
    stSide: 'right',
    swingSide: 'left',
    swingStartX: leftX,
    swingStartY: leftY,
  };
}

export function computeControl(
  obs: LipmState,
  ctrl: ControllerState,
  params: RobotParams,
  mode: ControlMode,
  dt: number,
  dcmGain: number,
  maxSteps: number,
): ControllerCommand {
  const omega0 = computeOmega0(params.zC);
  const xiX = computeDcm(obs.x, obs.dx, omega0);
  const xiY = computeDcm(obs.y, obs.dy, omega0);

  if (ctrl.inSwing) {
    const copX = ctrl.swingCopX;
    const copY = ctrl.swingCopY;
    const elapsed = ctrl.swingTicksElapsed + 1;
    const nextState: ControllerState =
      elapsed >= ctrl.swingTicksTotal
        ? {
            stanceFootX: ctrl.targetFootX,
            stanceFootY: ctrl.targetFootY,
            stanceSide: ctrl.stanceSide === 'right' ? 'left' : 'right',
            doubleSupport: false,
            otherFootX: ctrl.stanceFootX,
            otherFootY: ctrl.stanceFootY,
            inSwing: false,
            swingTicksElapsed: 0,
            swingTicksTotal: 0,
            swingCopX: 0,
            swingCopY: 0,
            swingStartX: ctrl.swingStartX,
            swingStartY: ctrl.swingStartY,
            swingSide: ctrl.swingSide,
            targetFootX: ctrl.targetFootX,
            targetFootY: ctrl.targetFootY,
            stepsTaken: ctrl.stepsTaken,
          }
        : {
            ...ctrl,
            doubleSupport: false,
            inSwing: true,
            swingTicksElapsed: elapsed,
          };
    const [cmpX, cmpY] = computeCmp(copX, copY, 0, 0, params.mass);
    return {
      copX,
      copY,
      lDotX: 0,
      lDotY: 0,
      cmpX,
      cmpY,
      activeStrategy: 'stepping',
      stepTriggered: false,
      plannedStanceX: ctrl.stanceFootX,
      plannedStanceY: ctrl.stanceFootY,
      plannedTargetX: ctrl.targetFootX,
      plannedTargetY: ctrl.targetFootY,
      nextState,
    };
  }

  const rect = supportRectForState(ctrl, params);
  const refX = ctrl.doubleSupport
    ? 0.5 * (ctrl.stanceFootX + ctrl.otherFootX)
    : ctrl.stanceFootX;
  const refY = ctrl.doubleSupport
    ? 0.5 * (ctrl.stanceFootY + ctrl.otherFootY)
    : ctrl.stanceFootY;

  const useCmp = mode === 'hip_cmp';
  const outsideSupport = !isInRect(xiX, xiY, rect, 1e-9);
  const shouldStep =
    mode === 'stepping' && ctrl.stepsTaken < maxSteps && outsideSupport;

  if (shouldStep) {
    const sel = selectInitialStanceAndSwing(ctrl, xiY);
    const swingTicks = Math.max(1, Math.round(params.stepDuration / dt));
    const effectiveSwingDt = swingTicks * dt;
    const [swingCopX, swingCopY, targetX, targetY] =
      computeOptimalFootPlacement(
        xiX,
        xiY,
        sel.stX,
        sel.stY,
        sel.swingSide,
        params,
        effectiveSwingDt,
      );
    const nextState: ControllerState =
      swingTicks === 1
        ? {
            stanceFootX: targetX,
            stanceFootY: targetY,
            stanceSide: sel.swingSide,
            doubleSupport: false,
            otherFootX: sel.stX,
            otherFootY: sel.stY,
            inSwing: false,
            swingTicksElapsed: 0,
            swingTicksTotal: 0,
            swingCopX: 0,
            swingCopY: 0,
            swingStartX: sel.swingStartX,
            swingStartY: sel.swingStartY,
            swingSide: sel.swingSide,
            targetFootX: targetX,
            targetFootY: targetY,
            stepsTaken: ctrl.stepsTaken + 1,
          }
        : {
            stanceFootX: sel.stX,
            stanceFootY: sel.stY,
            stanceSide: sel.stSide,
            doubleSupport: false,
            otherFootX: ctrl.otherFootX,
            otherFootY: ctrl.otherFootY,
            inSwing: true,
            swingTicksElapsed: 1,
            swingTicksTotal: swingTicks,
            swingCopX,
            swingCopY,
            swingStartX: sel.swingStartX,
            swingStartY: sel.swingStartY,
            swingSide: sel.swingSide,
            targetFootX: targetX,
            targetFootY: targetY,
            stepsTaken: ctrl.stepsTaken + 1,
          };
    const [cmpX, cmpY] = computeCmp(swingCopX, swingCopY, 0, 0, params.mass);
    return {
      copX: swingCopX,
      copY: swingCopY,
      lDotX: 0,
      lDotY: 0,
      cmpX,
      cmpY,
      activeStrategy: 'stepping',
      stepTriggered: true,
      plannedStanceX: sel.stX,
      plannedStanceY: sel.stY,
      plannedTargetX: targetX,
      plannedTargetY: targetY,
      nextState,
    };
  }

  const copDesX = xiX + dcmGain * (xiX - refX);
  const copDesY = xiY + dcmGain * (xiY - refY);
  const [copX, copY] = clampCopToRect(copDesX, copDesY, rect);

  let lDotX = 0;
  let lDotY = 0;
  if (useCmp) {
    lDotY = computeCmpAxis(
      xiX,
      copX,
      rect.xMin,
      rect.xMax,
      copDesX,
      obs.lY,
      params.maxAngularMomentumRateY,
      params.maxAngularMomentumY,
      params.mass,
      dt,
      1.0,
    );
    lDotX = computeCmpAxis(
      xiY,
      copY,
      rect.yMin,
      rect.yMax,
      copDesY,
      obs.lX,
      params.maxAngularMomentumRateX,
      params.maxAngularMomentumX,
      params.mass,
      dt,
      -1.0,
    );
  }
  const [cmpX, cmpY] = computeCmp(copX, copY, lDotX, lDotY, params.mass);
  const activeStrategy: ActiveStrategy =
    Math.abs(lDotX) > 1e-9 || Math.abs(lDotY) > 1e-9 ? 'hip_cmp' : 'ankle';
  return {
    copX,
    copY,
    lDotX,
    lDotY,
    cmpX,
    cmpY,
    activeStrategy,
    stepTriggered: false,
    plannedStanceX: ctrl.stanceFootX,
    plannedStanceY: ctrl.stanceFootY,
    plannedTargetX: ctrl.targetFootX,
    plannedTargetY: ctrl.targetFootY,
    nextState: ctrl,
  };
}

function initialControllerState(
  params: RobotParams,
  stanceMode: StanceMode,
): ControllerState {
  if (stanceMode === 'double') {
    const halfW = 0.5 * params.nominalStepWidth;
    return {
      stanceFootX: 0,
      stanceFootY: -halfW,
      stanceSide: 'right',
      doubleSupport: true,
      otherFootX: 0,
      otherFootY: halfW,
      inSwing: false,
      swingTicksElapsed: 0,
      swingTicksTotal: 0,
      swingCopX: 0,
      swingCopY: 0,
      swingStartX: 0,
      swingStartY: halfW,
      swingSide: 'left',
      targetFootX: 0,
      targetFootY: halfW,
      stepsTaken: 0,
    };
  }
  return {
    stanceFootX: 0,
    stanceFootY: 0,
    stanceSide: 'right',
    doubleSupport: false,
    otherFootX: 0,
    otherFootY: 0,
    inSwing: false,
    swingTicksElapsed: 0,
    swingTicksTotal: 0,
    swingCopX: 0,
    swingCopY: 0,
    swingStartX: 0,
    swingStartY: 0,
    swingSide: 'left',
    targetFootX: 0,
    targetFootY: 0,
    stepsTaken: 0,
  };
}

export function runLipmSimulation(config: PlaygroundConfig): SimulationResult {
  const params = buildEffectiveParams(config);
  const dt = config.dtS;
  const mu = params.frictionCoeff;
  const omega0 = computeOmega0(params.zC);
  const fallRadius = params.zC * Math.tan(DEFAULT_FALL_TILT_RAD);
  const nTicks = Math.max(1, Math.round(config.simDurationS / dt));
  const delaySteps = Math.max(0, Math.round(config.observationDelayS / dt));

  const rad = (config.pushAngleDeg * Math.PI) / 180;
  const dvX = config.pushDv * Math.cos(rad);
  const dvY = config.pushDv * Math.sin(rad);
  const isForcePulse = config.pushDurationS > 1e-6;
  const forcePulseX = isForcePulse
    ? (params.mass * dvX) / config.pushDurationS
    : 0;
  const forcePulseY = isForcePulse
    ? (params.mass * dvY) / config.pushDurationS
    : 0;
  const lastPushEnd = config.pushStartS + config.pushDurationS;
  const hadPush = Math.abs(config.pushDv) > 1e-9;

  let state: LipmState = {x: 0, y: 0, dx: 0, dy: 0, lX: 0, lY: 0};
  let ctrl = initialControllerState(params, config.stanceMode);

  const obsQueue: LipmState[] = [];
  for (let i = 0; i < delaySteps; i++) {
    obsQueue.push(state);
  }
  let obsHead = 0;
  let impulseAppliedOnce = false;

  const footprints: FootprintRecord[] =
    config.stanceMode === 'double'
      ? [
          {tick: 0, x: 0, y: -0.5 * params.nominalStepWidth, side: 'right'},
          {tick: 0, x: 0, y: 0.5 * params.nominalStepWidth, side: 'left'},
        ]
      : [{tick: 0, x: 0, y: 0, side: 'right'}];

  let maxComOffset = 0;
  let maxDcmOffset = 0;
  let maxLX = 0;
  let maxLY = 0;
  let maxLDotX = 0;
  let maxLDotY = 0;
  let maxFricUtil = 0;
  let fricViolated = false;
  let fricViolationCount = 0;
  let minStepWidth: number | null = null;
  const strategiesUsed: ActiveStrategy[] = [];
  const strategySet = new Set<ActiveStrategy>();
  const trajectory: TrajectoryPoint[] = [];

  let fallen = false;
  let fallReason: FallReason | null = null;
  let fallTimeS: number | null = null;
  let recoveryTimeS: number | null = null;

  const settleVelTol = 0.05 * omega0 * params.zC;
  const settlePosTol = Math.max((0.015 * params.zC) / 0.78, 0.004);
  let settleStreak = 0;
  const settleStreakNeeded = Math.max(1, Math.round(0.15 / dt));

  let ticksExecuted = 0;
  let prevInSwing = ctrl.inSwing;

  for (let tick = 0; tick < nTicks; tick++) {
    const t = tick * dt;
    ticksExecuted = tick + 1;
    let impulseThisTick = false;

    if (
      hadPush &&
      !isForcePulse &&
      !impulseAppliedOnce &&
      t + 1e-12 >= config.pushStartS
    ) {
      state = {
        ...state,
        dx: state.dx + dvX,
        dy: state.dy + dvY,
      };
      impulseAppliedOnce = true;
      impulseThisTick = true;
    }

    let fExtX = 0;
    let fExtY = 0;
    if (
      hadPush &&
      isForcePulse &&
      t >= config.pushStartS - 1e-12 &&
      t < lastPushEnd - 1e-12
    ) {
      fExtX = forcePulseX;
      fExtY = forcePulseY;
    }

    let obs: LipmState;
    if (delaySteps > 0) {
      obsQueue.push(state);
      obs = obsQueue[obsHead++];
    } else {
      obs = state;
    }

    const cmd = computeControl(
      obs,
      ctrl,
      params,
      config.mode,
      dt,
      config.dcmGain,
      config.maxSteps,
    );
    if (!strategySet.has(cmd.activeStrategy)) {
      strategySet.add(cmd.activeStrategy);
      strategiesUsed.push(cmd.activeStrategy);
    }

    // Compute step width against the pre-touchdown stance foot so 1-tick swings never report 0.
    if (cmd.stepTriggered) {
      const stepWidth = Math.abs(cmd.plannedTargetY - cmd.plannedStanceY);
      if (minStepWidth === null || stepWidth < minStepWidth) {
        minStepWidth = stepWidth;
      }
    }

    const [grfX, grfY, grfZ] = groundReactionForce(
      state,
      cmd.cmpX,
      cmd.cmpY,
      params,
    );
    const [violated, fT, fUtil] = checkFrictionCone(grfX, grfY, grfZ, mu);
    if (fUtil > maxFricUtil) maxFricUtil = fUtil;
    if (violated) {
      fricViolated = true;
      fricViolationCount += 1;
    }
    maxLDotX = Math.max(maxLDotX, Math.abs(cmd.lDotX));
    maxLDotY = Math.max(maxLDotY, Math.abs(cmd.lDotY));

    const xiX = computeDcm(state.x, state.dx, omega0);
    const xiY = computeDcm(state.y, state.dy, omega0);
    const refX = ctrl.doubleSupport
      ? 0.5 * (ctrl.stanceFootX + ctrl.otherFootX)
      : ctrl.stanceFootX;
    const refY = ctrl.doubleSupport
      ? 0.5 * (ctrl.stanceFootY + ctrl.otherFootY)
      : ctrl.stanceFootY;
    maxComOffset = Math.max(maxComOffset, Math.hypot(state.x - refX, state.y - refY));
    maxDcmOffset = Math.max(maxDcmOffset, Math.hypot(xiX - refX, xiY - refY));

    const displayInSwing = ctrl.inSwing || cmd.stepTriggered;
    const displaySwingProgress = ctrl.inSwing
      ? clamp(ctrl.swingTicksElapsed / Math.max(1, ctrl.swingTicksTotal), 0, 1)
      : cmd.stepTriggered
        ? 0.02
        : 0;
    const hasPlannedTarget =
      ctrl.inSwing || (cmd.stepTriggered && cmd.nextState.inSwing);

    trajectory.push({
      tick,
      t,
      x: state.x,
      y: state.y,
      dx: state.dx,
      dy: state.dy,
      xiX,
      xiY,
      copX: cmd.copX,
      copY: cmd.copY,
      cmpX: cmd.cmpX,
      cmpY: cmd.cmpY,
      lX: state.lX,
      lY: state.lY,
      lDotX: cmd.lDotX,
      lDotY: cmd.lDotY,
      grfX,
      grfY,
      grfZ,
      fT,
      frictionUtil: fUtil,
      frictionViolated: violated,
      stanceX: ctrl.stanceFootX,
      stanceY: ctrl.stanceFootY,
      stanceSide: ctrl.stanceSide,
      doubleSupport: ctrl.doubleSupport,
      otherFootX: ctrl.otherFootX,
      otherFootY: ctrl.otherFootY,
      inSwing: displayInSwing,
      swingProgress: displaySwingProgress,
      swingStartX: cmd.nextState.swingStartX,
      swingStartY: cmd.nextState.swingStartY,
      swingSide: cmd.nextState.swingSide,
      targetFootX: cmd.plannedTargetX,
      targetFootY: cmd.plannedTargetY,
      hasPlannedTarget,
      stepsTaken: ctrl.stepsTaken,
      strategy: cmd.activeStrategy,
      stepTriggered: cmd.stepTriggered,
      extForceX: fExtX,
      extForceY: fExtY,
      impulseApplied: impulseThisTick,
    });

    if (violated && config.slipCausesFall) {
      fallen = true;
      fallReason = 'friction_slip';
      fallTimeS = t;
      break;
    }

    state = stepZoh(
      state,
      cmd.copX,
      cmd.copY,
      params,
      dt,
      cmd.lDotX,
      cmd.lDotY,
      fExtX,
      fExtY,
    );
    ctrl = cmd.nextState;

    if (
      (prevInSwing && !ctrl.inSwing) ||
      (cmd.stepTriggered && !ctrl.inSwing)
    ) {
      footprints.push({
        tick: tick + 1,
        x: ctrl.stanceFootX,
        y: ctrl.stanceFootY,
        side: ctrl.stanceSide,
      });
    }
    prevInSwing = ctrl.inSwing;

    maxLX = Math.max(maxLX, Math.abs(state.lX));
    maxLY = Math.max(maxLY, Math.abs(state.lY));

    const distFromStance = Math.hypot(
      state.x - ctrl.stanceFootX,
      state.y - ctrl.stanceFootY,
    );
    if (!Number.isFinite(distFromStance) || distFromStance > fallRadius) {
      fallen = true;
      fallReason = 'tilt_exceeded';
      fallTimeS = t + dt;
      break;
    }

    if (hadPush && t + dt >= lastPushEnd && !ctrl.inSwing) {
      const xiNowX = computeDcm(state.x, state.dx, omega0);
      const xiNowY = computeDcm(state.y, state.dy, omega0);
      const sRect = supportRectForState(ctrl, params);
      if (
        isInRect(xiNowX, xiNowY, sRect, 1e-9) &&
        Math.hypot(state.dx, state.dy) <= settleVelTol &&
        Math.hypot(xiNowX - state.x, xiNowY - state.y) <=
          settlePosTol + settleVelTol / omega0
      ) {
        settleStreak += 1;
        if (recoveryTimeS === null && settleStreak >= settleStreakNeeded) {
          recoveryTimeS = t + dt - lastPushEnd;
        }
      } else {
        settleStreak = 0;
      }
    }
  }

  const finalXiX = computeDcm(state.x, state.dx, omega0);
  const finalXiY = computeDcm(state.y, state.dy, omega0);
  const finalRect = supportRectForState(ctrl, params);
  const inPoly = isInRect(finalXiX, finalXiY, finalRect, 1e-6);
  const recovered = !fallen && !ctrl.inSwing && inPoly;
  if (!fallen && !recovered) {
    fallReason = 'not_settled';
  }

  return {
    params,
    recovered,
    fallen,
    fallReason,
    fallTimeS,
    stepsTaken: ctrl.stepsTaken,
    delaySteps,
    maxComOffsetM: maxComOffset,
    maxDcmOffsetM: maxDcmOffset,
    maxAngularMomentumX: maxLX,
    maxAngularMomentumY: maxLY,
    maxAngularMomentumRateX: maxLDotX,
    maxAngularMomentumRateY: maxLDotY,
    maxFrictionUtilization: maxFricUtil,
    frictionViolated: fricViolated,
    frictionViolationCount: fricViolationCount,
    minStepWidthObservedM: minStepWidth,
    strategiesUsed,
    recoveryTimeS,
    ticks: ticksExecuted,
    trajectory,
    footprints,
    bounds: computeClosedFormSummary(params, config),
  };
}
