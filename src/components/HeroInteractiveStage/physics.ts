/**
 * Pure TypeScript, zero-dependency educational physics micro-kernels for the
 * homepage interactive hero stage.
 *
 * EDUCATIONAL DISCLAIMER
 * ----------------------
 * Both engines are intentionally minimal teaching visualizations:
 * 1) Planar 2-Link analytic IK + 2D velocity-level circular CBF projection
 *    (aligned with src/components/docs/practices/CbfSafetyFilterPlayground/simulation.ts).
 * 2) 2D sagittal Linear Inverted Pendulum Model (LIPM) + Instantaneous Capture
 *    Point (DCM) with exact ZOH integration and scale parameters mirrored from
 *    src/components/docs/practices/LipmBalancePlayground/simulation.ts.
 *
 * Neither kernel replaces full multi-body rigid dynamics, GPU simulators,
 * certified safety controllers, or hardware STO/SS1 safety circuits.
 */

export const GRAVITY = 9.81;
export const FALL_TILT_RAD = Math.PI / 4;

export function clamp(value: number, lo: number, hi: number): number {
  return Math.min(Math.max(value, lo), hi);
}

// ============================================================================
// 1) Planar 2-Link Arm Analytic IK + Circular CBF Safety Fence
// ============================================================================

export type CbfStatus = 'SAFE_NOMINAL' | 'SAFE_FILTERED' | 'COLLISION';

export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

export interface ArmConfig {
  readonly l1: number;
  readonly l2: number;
  readonly minReach: number;
  readonly maxReach: number;
  readonly obstacleCenter: Vec2;
  readonly obstacleRadius: number;
  readonly safetyMargin: number;
  readonly cbfAlpha: number;
  readonly kp: number;
  readonly uMax: number;
  readonly grabRadius: number;
}

export const DEFAULT_ARM_CONFIG: ArmConfig = {
  l1: 0.62,
  l2: 0.5,
  minReach: 0.16,
  maxReach: 1.08,
  // Placed in the primary forward-upward quadrant so sweeping between goals
  // naturally demonstrates sliding along the circular CBF safety fence.
  obstacleCenter: {x: 0.44, y: 0.2},
  obstacleRadius: 0.165,
  safetyMargin: 0.055,
  cbfAlpha: 8.0,
  kp: 9.0,
  uMax: 3.2,
  grabRadius: 0.075,
};

/** Safe collectible target points well inside the annulus and outside (R + m). */
export const ARM_GOALS: readonly Vec2[] = [
  {x: 0.78, y: 0.44},
  {x: 0.16, y: 0.58},
  {x: 0.72, y: -0.22},
  {x: 0.24, y: -0.26},
  {x: 0.86, y: 0.08},
  {x: 0.42, y: 0.64},
];

export interface IkSolution {
  readonly theta1: number;
  readonly theta2: number;
  readonly elbow: Vec2;
  readonly ee: Vec2;
}

export interface ArmSimState {
  readonly ee: Vec2;
  readonly target: Vec2;
  readonly goalIndex: number;
  readonly score: number;
  readonly trail: readonly Vec2[];
  readonly lastGrabAt: number;
}

export interface ArmStepResult {
  readonly state: ArmSimState;
  readonly ik: IkSolution;
  readonly status: CbfStatus;
  readonly barrierValue: number;
  readonly rawTargetBarrier: number;
  readonly fenceDistance: number;
  readonly surfaceDistance: number;
  readonly uNom: Vec2;
  readonly uSafe: Vec2;
  readonly interventionNorm: number;
  readonly grabbedGoal: boolean;
}

export function effectiveRadius(cfg: ArmConfig): number {
  return cfg.obstacleRadius + cfg.safetyMargin;
}

/** h(p) = ||p - c||^2 - (R + m)^2 >= 0 (mirrors CircleObstacle.barrier). */
export function circleBarrier(p: Vec2, cfg: ArmConfig): number {
  const dx = p.x - cfg.obstacleCenter.x;
  const dy = p.y - cfg.obstacleCenter.y;
  const rEff = effectiveRadius(cfg);
  return dx * dx + dy * dy - rEff * rEff;
}

/** grad h(p) = 2 * (p - c). */
export function circleBarrierGrad(p: Vec2, cfg: ArmConfig): Vec2 {
  return {
    x: 2 * (p.x - cfg.obstacleCenter.x),
    y: 2 * (p.y - cfg.obstacleCenter.y),
  };
}

/** Signed clearance from end-effector to the safety margin boundary (R + m). */
export function signedFenceDistance(p: Vec2, cfg: ArmConfig): number {
  return Math.hypot(p.x - cfg.obstacleCenter.x, p.y - cfg.obstacleCenter.y) - effectiveRadius(cfg);
}

/** Signed clearance from end-effector to the physical obstacle surface R. */
export function signedSurfaceDistance(p: Vec2, cfg: ArmConfig): number {
  return Math.hypot(p.x - cfg.obstacleCenter.x, p.y - cfg.obstacleCenter.y) - cfg.obstacleRadius;
}

/** Clamp a point into the conditioned reachable annulus [minReach, maxReach]. */
export function clampToReach(p: Vec2, cfg: ArmConfig): Vec2 {
  const dist = Math.hypot(p.x, p.y);
  if (dist < 1e-6) {
    return {x: cfg.minReach, y: 0};
  }
  const r = clamp(dist, cfg.minReach, cfg.maxReach);
  const scale = r / dist;
  return {x: p.x * scale, y: p.y * scale};
}

/** Position-level radial projection onto the safe exterior ||p - c|| >= R + m. */
export function projectOutsideFence(p: Vec2, cfg: ArmConfig, eps = 1e-4): Vec2 {
  const rEff = effectiveRadius(cfg) + eps;
  const dx = p.x - cfg.obstacleCenter.x;
  const dy = p.y - cfg.obstacleCenter.y;
  const dist = Math.hypot(dx, dy);
  if (dist >= rEff) return p;
  let nx: number;
  let ny: number;
  if (dist < 1e-6) {
    const cx = -cfg.obstacleCenter.x;
    const cy = -cfg.obstacleCenter.y;
    const cLen = Math.hypot(cx, cy) || 1;
    nx = cx / cLen;
    ny = cy / cLen;
  } else {
    nx = dx / dist;
    ny = dy / dist;
  }
  return clampToReach(
    {
      x: cfg.obstacleCenter.x + nx * rEff,
      y: cfg.obstacleCenter.y + ny * rEff,
    },
    cfg,
  );
}

/**
 * Closed-form Euclidean projection of uNom onto half-space {u : a^T u >= b}.
 * Matches solveSingleCbfQp in CbfSafetyFilterPlayground/simulation.ts.
 */
export function projectSingleHalfSpace(uNom: Vec2, a: Vec2, b: number): Vec2 {
  const aNormSq = a.x * a.x + a.y * a.y;
  if (aNormSq <= 1e-12) {
    return uNom;
  }
  const margin = a.x * uNom.x + a.y * uNom.y - b;
  if (margin >= 0) {
    return uNom;
  }
  const step = -margin / aNormSq;
  return {
    x: uNom.x + step * a.x,
    y: uNom.y + step * a.y,
  };
}

/**
 * Analytic planar 2-link IK (deterministic elbow-down / positive-bend branch
 * keeping the upper arm gracefully away from the primary obstacle center).
 */
export function solvePlanar2LinkIk(target: Vec2, cfg: ArmConfig): IkSolution {
  const clamped = clampToReach(target, cfg);
  const rSq = clamped.x * clamped.x + clamped.y * clamped.y;
  const cosTheta2 = clamp(
    (rSq - cfg.l1 * cfg.l1 - cfg.l2 * cfg.l2) / (2 * cfg.l1 * cfg.l2),
    -1,
    1,
  );
  // Negative theta2 curves the elbow downward (in y-up math coords) so the arm
  // naturally sweeps beneath the obstacle at (0.44, 0.20) when reaching right.
  const theta2 = -Math.acos(cosTheta2);
  const k1 = cfg.l1 + cfg.l2 * Math.cos(theta2);
  const k2 = cfg.l2 * Math.sin(theta2);
  const theta1 = Math.atan2(clamped.y, clamped.x) - Math.atan2(k2, k1);
  const elbow: Vec2 = {
    x: cfg.l1 * Math.cos(theta1),
    y: cfg.l1 * Math.sin(theta1),
  };
  const ee: Vec2 = {
    x: elbow.x + cfg.l2 * Math.cos(theta1 + theta2),
    y: elbow.y + cfg.l2 * Math.sin(theta1 + theta2),
  };
  return {theta1, theta2, elbow, ee};
}

export function createInitialArmState(cfg: ArmConfig = DEFAULT_ARM_CONFIG): ArmSimState {
  // Start safely to the left of the CBF fence so dragging straight toward the
  // first goal orb immediately demonstrates closed-form fence deflection.
  const start: Vec2 = {x: 0.2, y: 0.04};
  const clamped = clampToReach(start, cfg);
  return {
    ee: clamped,
    target: clamped,
    goalIndex: 0,
    score: 0,
    trail: [clamped],
    lastGrabAt: 0,
  };
}

function clampSpeed(v: Vec2, uMax: number): Vec2 {
  const mag = Math.hypot(v.x, v.y);
  if (mag <= uMax || mag < 1e-12) return v;
  const s = uMax / mag;
  return {x: v.x * s, y: v.y * s};
}

/**
 * Evaluate current arm geometry & CBF telemetry without advancing time.
 * Useful for initial SSR render and static reduced-motion inspection.
 */
export function evaluateArmState(
  state: ArmSimState,
  cbfEnabled: boolean,
  cfg: ArmConfig = DEFAULT_ARM_CONFIG,
): ArmStepResult {
  const clampedTarget = clampToReach(state.target, cfg);
  const safeEe = cbfEnabled ? projectOutsideFence(state.ee, cfg, 0) : state.ee;
  const ik = solvePlanar2LinkIk(safeEe, cfg);
  const rawNom = clampSpeed(
    {x: cfg.kp * (clampedTarget.x - ik.ee.x), y: cfg.kp * (clampedTarget.y - ik.ee.y)},
    cfg.uMax,
  );
  const hVal = circleBarrier(ik.ee, cfg);
  const rawTargetH = circleBarrier(clampedTarget, cfg);
  const grad = circleBarrierGrad(ik.ee, cfg);
  const uSafe = cbfEnabled
    ? projectSingleHalfSpace(rawNom, grad, -cfg.cbfAlpha * Math.max(0, hVal))
    : rawNom;
  const interventionNorm = Math.hypot(uSafe.x - rawNom.x, uSafe.y - rawNom.y);

  let status: CbfStatus = 'SAFE_NOMINAL';
  if (!cbfEnabled && hVal < 0) {
    status = 'COLLISION';
  } else if (cbfEnabled && (interventionNorm > 1e-3 || rawTargetH < 0)) {
    status = 'SAFE_FILTERED';
  }

  return {
    state: safeEe === state.ee ? state : {...state, ee: safeEe},
    ik,
    status,
    barrierValue: hVal,
    rawTargetBarrier: rawTargetH,
    fenceDistance: signedFenceDistance(ik.ee, cfg),
    surfaceDistance: signedSurfaceDistance(ik.ee, cfg),
    uNom: rawNom,
    uSafe,
    interventionNorm,
    grabbedGoal: false,
  };
}

/**
 * Advance the planar 2-link end-effector toward `target` using closed-form
 * velocity-level CBF projection (when enabled) plus a discrete convex-disk
 * boundary guard so Euler integration never clips inside (R + m).
 */
export function stepArmSimulation(
  state: ArmSimState,
  target: Vec2,
  cbfEnabled: boolean,
  dtS: number,
  nowMs: number,
  cfg: ArmConfig = DEFAULT_ARM_CONFIG,
  maxTrail = 28,
): ArmStepResult {
  const clampedTarget = clampToReach(target, cfg);
  const startEe = cbfEnabled ? projectOutsideFence(state.ee, cfg, 0) : state.ee;
  const uNom = clampSpeed(
    {x: cfg.kp * (clampedTarget.x - startEe.x), y: cfg.kp * (clampedTarget.y - startEe.y)},
    cfg.uMax,
  );
  const hStart = circleBarrier(startEe, cfg);
  const grad = circleBarrierGrad(startEe, cfg);
  const uSafe = cbfEnabled
    ? projectSingleHalfSpace(uNom, grad, -cfg.cbfAlpha * Math.max(0, hStart))
    : uNom;

  let nextEe = clampToReach(
    {
      x: startEe.x + uSafe.x * dtS,
      y: startEe.y + uSafe.y * dtS,
    },
    cfg,
  );

  let projected = false;
  if (cbfEnabled && circleBarrier(nextEe, cfg) < 0) {
    nextEe = projectOutsideFence(nextEe, cfg, 1e-4);
    projected = true;
  }

  const ik = solvePlanar2LinkIk(nextEe, cfg);
  const hNext = circleBarrier(ik.ee, cfg);
  const rawTargetH = circleBarrier(clampedTarget, cfg);
  const interventionNorm = Math.hypot(uSafe.x - uNom.x, uSafe.y - uNom.y);

  let status: CbfStatus = 'SAFE_NOMINAL';
  if (!cbfEnabled && hNext < 0) {
    status = 'COLLISION';
  } else if (cbfEnabled && (interventionNorm > 1e-3 || projected || rawTargetH < 0)) {
    status = 'SAFE_FILTERED';
  }

  // Update path trail only when the end-effector actually moves visibly.
  const prevTail = state.trail[state.trail.length - 1];
  const moved = !prevTail || Math.hypot(ik.ee.x - prevTail.x, ik.ee.y - prevTail.y) > 0.015;
  const trail = moved
    ? [...state.trail.slice(-(maxTrail - 1)), ik.ee]
    : state.trail;

  const goal = ARM_GOALS[state.goalIndex % ARM_GOALS.length];
  const canScore = cbfEnabled ? hNext >= -1e-4 : true;
  const grabbedGoal = canScore && Math.hypot(ik.ee.x - goal.x, ik.ee.y - goal.y) <= cfg.grabRadius;

  const nextState: ArmSimState = {
    ee: ik.ee,
    target: clampedTarget,
    goalIndex: grabbedGoal ? (state.goalIndex + 1) % ARM_GOALS.length : state.goalIndex,
    score: grabbedGoal ? state.score + 1 : state.score,
    trail,
    lastGrabAt: grabbedGoal ? nowMs : state.lastGrabAt,
  };

  return {
    state: nextState,
    ik,
    status,
    barrierValue: hNext,
    rawTargetBarrier: rawTargetH,
    fenceDistance: signedFenceDistance(ik.ee, cfg),
    surfaceDistance: signedSurfaceDistance(ik.ee, cfg),
    uNom,
    uSafe,
    interventionNorm,
    grabbedGoal,
  };
}

/**
 * Deterministic instant placement for reduced-motion or keyboard nudging so
 * the end-effector tracks the target without needing a continuous idle loop.
 */
export function snapArmToTarget(
  state: ArmSimState,
  target: Vec2,
  cbfEnabled: boolean,
  nowMs: number,
  cfg: ArmConfig = DEFAULT_ARM_CONFIG,
): ArmStepResult {
  const clampedTarget = clampToReach(target, cfg);
  const rawTargetH = circleBarrier(clampedTarget, cfg);
  const nextEe = cbfEnabled && rawTargetH < 0
    ? projectOutsideFence(clampedTarget, cfg, 1e-4)
    : clampedTarget;
  const ik = solvePlanar2LinkIk(nextEe, cfg);
  const hNext = circleBarrier(ik.ee, cfg);

  const goal = ARM_GOALS[state.goalIndex % ARM_GOALS.length];
  const grabbedGoal = Math.hypot(ik.ee.x - goal.x, ik.ee.y - goal.y) <= cfg.grabRadius;

  const nextState: ArmSimState = {
    ee: ik.ee,
    target: clampedTarget,
    goalIndex: grabbedGoal ? (state.goalIndex + 1) % ARM_GOALS.length : state.goalIndex,
    score: grabbedGoal ? state.score + 1 : state.score,
    trail: [...state.trail.slice(-27), ik.ee],
    lastGrabAt: grabbedGoal ? nowMs : state.lastGrabAt,
  };

  let status: CbfStatus = 'SAFE_NOMINAL';
  if (!cbfEnabled && hNext < 0) status = 'COLLISION';
  else if (cbfEnabled && rawTargetH < 0) status = 'SAFE_FILTERED';

  const uNom = {x: clampedTarget.x - state.ee.x, y: clampedTarget.y - state.ee.y};
  const uSafe = {x: ik.ee.x - state.ee.x, y: ik.ee.y - state.ee.y};

  return {
    state: nextState,
    ik,
    status,
    barrierValue: hNext,
    rawTargetBarrier: rawTargetH,
    fenceDistance: signedFenceDistance(ik.ee, cfg),
    surfaceDistance: signedSurfaceDistance(ik.ee, cfg),
    uNom,
    uSafe,
    interventionNorm: Math.hypot(uSafe.x - uNom.x, uSafe.y - uNom.y),
    grabbedGoal,
  };
}

// ============================================================================
// 2) 2D Sagittal LIPM + Instantaneous Capture Point (DCM) Push Recovery
// ============================================================================

export type LipmRobotId = 'g1_scale' | 'microduck_scale';
export type LipmStatus = 'BALANCED' | 'STEPPING' | 'FALLEN';

export interface LipmRobotParams {
  readonly id: LipmRobotId;
  readonly zC: number;
  readonly mass: number;
  readonly footXMin: number;
  readonly footXMax: number;
  readonly maxStepLength: number;
  readonly stepDuration: number;
  readonly dcmGain: number;
  readonly maxAutoSteps: number;
  readonly maxPushDv: number;
  readonly backPushDv: number;
  readonly gentlePushDv: number;
  readonly stepPushDv: number;
  readonly hardPushDv: number;
}

/**
 * Scale parameters mirrored verbatim from
 * src/components/docs/practices/LipmBalancePlayground/simulation.ts.
 */
export const LIPM_ROBOTS: Record<LipmRobotId, LipmRobotParams> = {
  g1_scale: {
    id: 'g1_scale',
    zC: 0.78,
    mass: 35.0,
    footXMin: -0.07,
    footXMax: 0.13,
    maxStepLength: 0.45,
    stepDuration: 0.3,
    dcmGain: 1.5,
    maxAutoSteps: 4,
    maxPushDv: 1.75,
    backPushDv: -0.55,
    gentlePushDv: 0.34,
    stepPushDv: 0.85,
    hardPushDv: 1.5,
  },
  microduck_scale: {
    id: 'microduck_scale',
    zC: 0.115,
    mass: 0.85,
    footXMin: -0.02,
    footXMax: 0.035,
    maxStepLength: 0.09,
    stepDuration: 0.16,
    dcmGain: 1.5,
    maxAutoSteps: 4,
    maxPushDv: 0.9,
    backPushDv: -0.3,
    gentlePushDv: 0.22,
    stepPushDv: 0.45,
    hardPushDv: 0.68,
  },
};

export interface LipmStageState {
  readonly robotId: LipmRobotId;
  readonly x: number;
  readonly dx: number;
  readonly stanceFootX: number;
  readonly otherFootX: number;
  readonly copX: number;
  readonly xiX: number;
  readonly thetaRad: number;
  readonly inSwing: boolean;
  readonly swingElapsedS: number;
  readonly swingStartX: number;
  readonly swingTargetX: number;
  readonly stepsTaken: number;
  readonly fallen: boolean;
  readonly fallDirection: 1 | -1;
  readonly lastPushDv: number;
  readonly lastPushAgeS: number;
  readonly cameraX: number;
  readonly settled: boolean;
  readonly status: LipmStatus;
}

export function lipmOmega0(params: LipmRobotParams): number {
  return Math.sqrt(GRAVITY / params.zC);
}

export function createInitialLipmState(robotId: LipmRobotId = 'g1_scale'): LipmStageState {
  return {
    robotId,
    x: 0,
    dx: 0,
    stanceFootX: 0,
    otherFootX: -0.03 * (robotId === 'g1_scale' ? 1 : 0.25),
    copX: 0,
    xiX: 0,
    thetaRad: 0,
    inSwing: false,
    swingElapsedS: 0,
    swingStartX: 0,
    swingTargetX: 0,
    stepsTaken: 0,
    fallen: false,
    fallDirection: 1,
    lastPushDv: 0,
    lastPushAgeS: 99,
    cameraX: 0,
    settled: true,
    status: 'BALANCED',
  };
}

/** Apply an instantaneous sagittal velocity impulse Δv (m/s) to the robot CoM. */
export function applyLipmImpulse(state: LipmStageState, rawDv: number): LipmStageState {
  const params = LIPM_ROBOTS[state.robotId];
  const dv = clamp(rawDv, -params.maxPushDv, params.maxPushDv);
  if (state.fallen) {
    // Allow pushing a fallen robot only via reset; ignore tiny accidental nudges.
    return state;
  }
  const omega0 = lipmOmega0(params);
  const nextDx = state.dx + dv;
  const nextXi = state.x + nextDx / omega0;
  return {
    ...state,
    dx: nextDx,
    xiX: nextXi,
    lastPushDv: dv,
    lastPushAgeS: 0,
    settled: false,
    status: state.inSwing ? 'STEPPING' : 'BALANCED',
  };
}

function zohStep1d(
  x: number,
  dx: number,
  cop: number,
  omega0: number,
  dt: number,
): readonly [number, number] {
  const wdt = omega0 * dt;
  const ch = Math.cosh(wdt);
  const sh = Math.sinh(wdt);
  const rel = x - cop;
  return [
    cop + ch * rel + (sh / omega0) * dx,
    omega0 * sh * rel + ch * dx,
  ];
}

/** Advance the sagittal LIPM state by dtS seconds with exact ZOH integration. */
export function stepLipmStage(
  state: LipmStageState,
  dtS: number,
  autoStep: boolean,
): LipmStageState {
  const params = LIPM_ROBOTS[state.robotId];
  const omega0 = lipmOmega0(params);
  const dt = clamp(dtS, 0, 0.025);
  const nextPushAge = Math.min(99, state.lastPushAgeS + dt);

  if (state.fallen) {
    const cam = state.cameraX + (state.x - state.cameraX) * Math.min(1, dt * 6);
    const settled = Math.abs(cam - state.cameraX) < 0.0005 && nextPushAge > 1.2;
    return {
      ...state,
      cameraX: cam,
      lastPushAgeS: nextPushAge,
      settled,
      status: 'FALLEN',
    };
  }

  let {x, dx, stanceFootX, otherFootX, inSwing, swingElapsedS, swingStartX, swingTargetX, stepsTaken} = state;

  // Ankle CoP feedback law (exponentially stabilizes xi toward stanceFootX).
  const xi = x + dx / omega0;
  const copDes = xi + params.dcmGain * (xi - stanceFootX);
  const copMin = stanceFootX + params.footXMin;
  const copMax = stanceFootX + params.footXMax;
  const copX = clamp(copDes, copMin, copMax);

  // Check if the capture point escapes the stance foot support polygon.
  const triggerMargin = 0.008 * params.zC;
  const outsideFwd = xi > copMax + triggerMargin;
  const outsideBwd = xi < copMin - triggerMargin;
  if (autoStep && !inSwing && stepsTaken < params.maxAutoSteps && (outsideFwd || outsideBwd)) {
    const xiTouchdown = copX + (xi - copX) * Math.exp(omega0 * params.stepDuration);
    const stepTarget = clamp(
      xiTouchdown,
      stanceFootX - params.maxStepLength,
      stanceFootX + params.maxStepLength,
    );
    inSwing = true;
    swingElapsedS = 0;
    swingStartX = otherFootX;
    swingTargetX = stepTarget;
  }

  // Exact ZOH integration using current saturated ankle CoP.
  const [nextX, nextDx] = zohStep1d(x, dx, copX, omega0, dt);
  x = nextX;
  dx = nextDx;

  if (inSwing) {
    swingElapsedS += dt;
    if (swingElapsedS >= params.stepDuration) {
      otherFootX = stanceFootX;
      stanceFootX = swingTargetX;
      inSwing = false;
      swingElapsedS = 0;
      stepsTaken += 1;
    }
  }

  const nextXi = x + dx / omega0;
  const thetaRad = Math.atan2(x - stanceFootX, params.zC);

  if (Math.abs(thetaRad) > FALL_TILT_RAD) {
    return {
      ...state,
      x,
      dx,
      stanceFootX,
      otherFootX,
      copX,
      xiX: nextXi,
      thetaRad: Math.sign(thetaRad) * FALL_TILT_RAD,
      inSwing: false,
      swingElapsedS: 0,
      swingStartX,
      swingTargetX,
      stepsTaken,
      fallen: true,
      fallDirection: thetaRad >= 0 ? 1 : -1,
      lastPushAgeS: nextPushAge,
      cameraX: state.cameraX + (x - state.cameraX) * Math.min(1, dt * 6),
      settled: false,
      status: 'FALLEN',
    };
  }

  const cameraX = state.cameraX + (x - state.cameraX) * Math.min(1, dt * 5.5);
  const posErr = Math.abs(x - stanceFootX);
  const velTol = 0.004 * omega0 * params.zC;
  const posTol = 0.003 * params.zC;
  const camErr = Math.abs(cameraX - x);
  const settled =
    !inSwing &&
    posErr < posTol &&
    Math.abs(dx) < velTol &&
    camErr < 0.001 * params.zC &&
    nextPushAge > 0.9;

  // Reset step counter once the robot comes back to a calm upright stance.
  if (settled) {
    x = stanceFootX;
    dx = 0;
    stepsTaken = 0;
  }

  const status: LipmStatus = inSwing || Math.abs(thetaRad) > 0.22 ? 'STEPPING' : 'BALANCED';

  return {
    ...state,
    x,
    dx,
    stanceFootX,
    otherFootX,
    copX: clamp(copX, stanceFootX + params.footXMin, stanceFootX + params.footXMax),
    xiX: x + dx / omega0,
    thetaRad: Math.atan2(x - stanceFootX, params.zC),
    inSwing,
    swingElapsedS,
    swingStartX,
    swingTargetX,
    stepsTaken,
    fallen: false,
    fallDirection: state.fallDirection,
    lastPushAgeS: nextPushAge,
    cameraX,
    settled,
    status,
  };
}

/**
 * Compute swing foot horizontal position and lift height (meters) for rendering.
 */
export function getSwingFootPose(state: LipmStageState): {readonly x: number; readonly z: number} {
  const params = LIPM_ROBOTS[state.robotId];
  if (!state.inSwing) {
    return {x: state.otherFootX, z: 0};
  }
  const u = clamp(state.swingElapsedS / params.stepDuration, 0, 1);
  // Smoothstep horizontal progression + parabolic clearance arc.
  const ease = u * u * (3 - 2 * u);
  const lift = 0.14 * params.zC * 4 * u * (1 - u);
  return {
    x: state.swingStartX + (state.swingTargetX - state.swingStartX) * ease,
    z: lift,
  };
}

/**
 * Advance a push impulse to completion (used when prefers-reduced-motion is on
 * so the learner still gets immediate deterministic feedback without rAF loops).
 */
export function simulateLipmToOutcome(
  initial: LipmStageState,
  dv: number,
  autoStep: boolean,
  maxSimS = 3.5,
): LipmStageState {
  let s = applyLipmImpulse(initial, dv);
  const dt = 0.005;
  const maxTicks = Math.round(maxSimS / dt);
  for (let i = 0; i < maxTicks; i++) {
    s = stepLipmStage(s, dt, autoStep);
    if (s.fallen || s.settled) break;
  }
  return s;
}
