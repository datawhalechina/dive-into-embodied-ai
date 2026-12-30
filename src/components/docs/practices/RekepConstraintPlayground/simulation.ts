/**
 * Pure TypeScript 1:1 mirror of codes/practices/robot-arm/rekep-constraint-sandbox/
 * (geometry.py, constraints.py, optimizer.py, and run_sandbox.py).
 *
 * Zero external dependencies. All workspace bounds, teapot offsets, obstacle radii,
 * safety margins, and tolerances are idealized educational example parameters
 * (NOT real robot calibration values or a 3D SE(3) DINOv2/VLM/OmniGibson reproduction).
 */

export type Point2D = readonly [number, number];
export type Keypoints = readonly Point2D[];
export type CostFn = (keypoints: Keypoints) => number;

export type ConstraintKind = 'subgoal' | 'path' | 'invariant';

export const FAIL_CLOSED_VIOLATION = 1.0;

export const STATUS_CONVERGED = 'CONVERGED';
export const STATUS_INFEASIBLE = 'INFEASIBLE_CONFLICT';
export const STATUS_MAX_ITER = 'MAX_ITER_EXCEEDED';
export const STATUS_INVALID_NAN = 'INVALID_INPUT_NAN';

export type SolveStatus =
  | typeof STATUS_CONVERGED
  | typeof STATUS_INFEASIBLE
  | typeof STATUS_MAX_ITER
  | typeof STATUS_INVALID_NAN;

export interface Pose2D {
  readonly x: number;
  readonly y: number;
  readonly theta: number;
}

export interface WorkspaceBounds2D {
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
  readonly thetaMin: number;
  readonly thetaMax: number;
}

export interface ConstraintSpec {
  readonly name: string;
  readonly fn: CostFn;
  readonly weight: number;
  readonly hard: boolean;
  readonly kind: ConstraintKind;
  readonly description: string;
}

export interface ConstraintResidual {
  readonly name: string;
  readonly kind: ConstraintKind;
  readonly hard: boolean;
  readonly residual: number;
  readonly nodeIndex: number | null;
}

export interface SolverConfig {
  readonly epsFeas: number;
  readonly maxIter: number;
  readonly fdEps: number;
  readonly regWeight: number;
  readonly regScales: readonly [number, number, number];
  readonly lmInit: number;
  readonly lmMin: number;
  readonly lmMax: number;
  readonly lmGrow: number;
  readonly lmShrink: number;
  readonly lmMaxRetries: number;
  readonly armijoC1: number;
  readonly armijoMaxSteps: number;
  readonly gradTol: number;
  readonly stepTol: number;
  readonly costTol: number;
  readonly smoothVelWeight: number;
  readonly smoothAccWeight: number;
  readonly pathConstraintScale: number;
  readonly segmentSubsamples: number;
  /** Interactive ablation switch (default true to mirror Python optimizer.py). */
  readonly enableMidpointConstraints: boolean;
}

export const DEFAULT_SOLVER_CONFIG: SolverConfig = {
  epsFeas: 1e-3,
  maxIter: 120,
  fdEps: 1e-5,
  regWeight: 1e-4,
  regScales: [1.0, 1.0, 0.25],
  lmInit: 1e-3,
  lmMin: 1e-8,
  lmMax: 1e6,
  lmGrow: 5.0,
  lmShrink: 3.0,
  lmMaxRetries: 12,
  armijoC1: 1e-4,
  armijoMaxSteps: 12,
  gradTol: 1e-6,
  stepTol: 1e-7,
  costTol: 1e-10,
  smoothVelWeight: 1e-3,
  smoothAccWeight: 3e-3,
  pathConstraintScale: 50.0,
  segmentSubsamples: 4,
  enableMidpointConstraints: true,
};

export interface SubgoalIterationSnapshot {
  readonly iter: number;
  readonly pose: Pose2D;
  readonly objective: number;
  readonly maxHardViolation: number;
  readonly residuals: readonly ConstraintResidual[];
  readonly lmLambda: number;
}

export interface SubgoalSolveResult {
  readonly status: SolveStatus;
  readonly safeToExecute: boolean;
  /** Strictly null whenever safeToExecute is false (fail-closed contract). */
  readonly pose: Pose2D | null;
  readonly objective: number | null;
  readonly maxHardViolation: number | null;
  readonly residuals: readonly ConstraintResidual[];
  readonly conflictingConstraints: readonly ConstraintResidual[];
  readonly iterations: number;
  readonly startsEvaluated: number;
  readonly selectedStartIndex: number | null;
  readonly lmLambdaFinal: number | null;
  readonly costHistory: readonly number[];
  readonly reason: string;
  /** Diagnostic-only data for replay visualization (never executed). */
  readonly diagnosticPose: Pose2D | null;
  readonly startSeeds: readonly Pose2D[];
  readonly snapshots: readonly SubgoalIterationSnapshot[];
}

export interface SubsampleViolationPoint {
  readonly segIndex: number;
  readonly s: number;
  readonly nodeIndex: number;
  readonly constraintName: string;
  readonly residual: number;
  readonly bodyPos: Point2D;
  readonly spoutPos: Point2D;
  readonly pose: Pose2D;
}

export interface PathIterationSnapshot {
  readonly iter: number;
  readonly nodes: readonly Pose2D[];
  readonly objective: number;
  readonly maxHardViolation: number;
  readonly lmLambda: number;
  readonly residualsWorstByName: readonly ConstraintResidual[];
  readonly subsampleViolations: readonly SubsampleViolationPoint[];
}

export interface PathSolveResult {
  readonly status: SolveStatus;
  readonly safeToExecute: boolean;
  /** Strictly empty whenever safeToExecute is false (fail-closed contract). */
  readonly trajectory: readonly Pose2D[];
  readonly selectedInit: string | null;
  readonly objective: number | null;
  readonly maxHardViolation: number | null;
  readonly pathLengthM: number | null;
  readonly conflictingConstraints: readonly ConstraintResidual[];
  readonly iterations: number;
  readonly candidatesEvaluated: number;
  readonly costHistory: readonly number[];
  readonly reason: string;
  /** Diagnostic-only data for replay visualization (never executed). */
  readonly diagnosticTrajectory: readonly Pose2D[];
  readonly worstResidualsByName: readonly ConstraintResidual[];
  readonly subsampleViolations: readonly SubsampleViolationPoint[];
  readonly minBodyDistM: number | null;
  readonly minSpoutDistM: number | null;
  readonly snapshots: readonly PathIterationSnapshot[];
}

// ============================================================================
// geometry.py 1:1 mirror
// ============================================================================

export function allFinite(values: readonly number[]): boolean {
  for (let i = 0; i < values.length; i++) {
    const value = values[i];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return false;
    }
  }
  return true;
}

/** Normalize angle to (-pi, pi], wrapping -pi to +pi, preserving non-finite values. */
export function wrapAngle(theta: number): number {
  if (typeof theta !== 'number') {
    return Number.NaN;
  }
  if (!Number.isFinite(theta)) {
    return theta;
  }
  const wrapped = Math.atan2(Math.sin(theta), Math.cos(theta));
  if (wrapped <= -Math.PI) {
    return Math.PI;
  }
  return wrapped;
}

export function poseIsFinite(pose: Pose2D): boolean {
  return allFinite([pose.x, pose.y, pose.theta]);
}

export function boundsIsValid(bounds: WorkspaceBounds2D): boolean {
  return (
    allFinite([
      bounds.xMin,
      bounds.xMax,
      bounds.yMin,
      bounds.yMax,
      bounds.thetaMin,
      bounds.thetaMax,
    ]) &&
    bounds.xMin <= bounds.xMax &&
    bounds.yMin <= bounds.yMax &&
    bounds.thetaMin <= bounds.thetaMax
  );
}

export function boundsClip(bounds: WorkspaceBounds2D, pose: Pose2D): Pose2D {
  const x = Math.min(Math.max(pose.x, bounds.xMin), bounds.xMax);
  const y = Math.min(Math.max(pose.y, bounds.yMin), bounds.yMax);
  const theta = Math.min(Math.max(wrapAngle(pose.theta), bounds.thetaMin), bounds.thetaMax);
  return {x, y, theta};
}

export function boundsContains(
  bounds: WorkspaceBounds2D,
  pose: Pose2D,
  tol = 1e-12,
): boolean {
  if (!poseIsFinite(pose)) return false;
  const theta = wrapAngle(pose.theta);
  return (
    bounds.xMin - tol <= pose.x &&
    pose.x <= bounds.xMax + tol &&
    bounds.yMin - tol <= pose.y &&
    pose.y <= bounds.yMax + tol &&
    bounds.thetaMin - tol <= theta &&
    theta <= bounds.thetaMax + tol
  );
}

export function poseDelta(a: Pose2D, b: Pose2D): [number, number, number] {
  return [a.x - b.x, a.y - b.y, wrapAngle(a.theta - b.theta)];
}

/**
 * Forward-propagate rigidly attached 2D keypoints under SE(2) motion:
 * k_j(q) = R(theta) R(theta_0)^T (k_{j,0} - p_0) + p for j in attachedIndices.
 */
export function propagateAttachedKeypoints(
  keypoints0: Keypoints,
  pose0: Pose2D,
  pose: Pose2D,
  attachedIndices: readonly number[],
): Point2D[] {
  const attached = new Set(attachedIndices);
  const dtheta = pose.theta - pose0.theta;
  const c = Math.cos(dtheta);
  const s = Math.sin(dtheta);
  const out: Point2D[] = new Array(keypoints0.length);
  for (let idx = 0; idx < keypoints0.length; idx++) {
    const pt = keypoints0[idx];
    if (attached.has(idx)) {
      const rx = pt[0] - pose0.x;
      const ry = pt[1] - pose0.y;
      out[idx] = [pose.x + c * rx - s * ry, pose.y + s * rx + c * ry];
    } else {
      out[idx] = [pt[0], pt[1]];
    }
  }
  return out;
}

export function vecDot(a: readonly number[], b: readonly number[]): number {
  let sum = 0.0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    sum += a[i] * b[i];
  }
  return sum;
}

export function vecNorm(v: readonly number[]): number {
  let sum = 0.0;
  for (let i = 0; i < v.length; i++) {
    sum += v[i] * v[i];
  }
  return Math.sqrt(sum);
}

/**
 * Solve dense A x = b via Gaussian elimination with partial pivoting.
 * Throws Error on shape mismatch, non-finite values, or singular matrix.
 */
export function solveLinearSystem(
  a: readonly (readonly number[])[],
  b: readonly number[],
  pivotTol = 1e-12,
): number[] {
  const n = a.length;
  if (n === 0 || b.length !== n) {
    throw new Error('Matrix must be non-empty square matching vector length');
  }
  if (!allFinite(b)) {
    throw new Error('Non-finite value detected in RHS vector b');
  }

  const aug: number[][] = new Array(n);
  for (let i = 0; i < n; i++) {
    const row = a[i];
    if (row.length !== n) {
      throw new Error(`Matrix is not square at row ${i}: expected ${n}, got ${row.length}`);
    }
    if (!allFinite(row)) {
      throw new Error(`Non-finite value detected in matrix row ${i}`);
    }
    const copy = new Array<number>(n + 1);
    for (let j = 0; j < n; j++) copy[j] = row[j];
    copy[n] = b[i];
    aug[i] = copy;
  }

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(aug[col][col]);
    for (let r = col + 1; r < n; r++) {
      const cand = Math.abs(aug[r][col]);
      if (cand > maxAbs) {
        maxAbs = cand;
        pivotRow = r;
      }
    }
    const pivotVal = aug[pivotRow][col];
    if (!Number.isFinite(pivotVal) || Math.abs(pivotVal) < pivotTol) {
      throw new Error(`Singular or ill-conditioned matrix at column ${col} (pivot=${pivotVal})`);
    }
    if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }

    const pivot = aug[col][col];
    const pivotRowArr = aug[col];
    for (let r = col + 1; r < n; r++) {
      const rowArr = aug[r];
      const factor = rowArr[col] / pivot;
      if (factor === 0.0) continue;
      rowArr[col] = 0.0;
      for (let c = col + 1; c <= n; c++) {
        rowArr[c] -= factor * pivotRowArr[c];
      }
    }
  }

  const x = new Array<number>(n).fill(0.0);
  for (let i = n - 1; i >= 0; i--) {
    let rhs = aug[i][n];
    for (let j = i + 1; j < n; j++) {
      rhs -= aug[i][j] * x[j];
    }
    const val = rhs / aug[i][i];
    if (!Number.isFinite(val)) {
      throw new Error(`Non-finite solution produced at index ${i}`);
    }
    x[i] = val;
  }
  return x;
}

// ============================================================================
// constraints.py 1:1 mirror
// ============================================================================

export function keypointsAllFinite(keypoints: Keypoints): boolean {
  for (let i = 0; i < keypoints.length; i++) {
    const pt = keypoints[i];
    if (pt.length !== 2 || !allFinite(pt)) {
      return false;
    }
  }
  return true;
}

function validIndex(keypoints: Keypoints, idx: number): boolean {
  return idx >= 0 && idx < keypoints.length && keypoints[idx].length === 2 && allFinite(keypoints[idx]);
}

export function makeAlignToTargetConstraint(
  name: string,
  sourceIdx: number,
  targetIdx: number,
  options: {
    offset?: Point2D;
    tolM?: number;
    weight?: number;
    hard?: boolean;
    kind?: ConstraintKind;
    description?: string;
  } = {},
): ConstraintSpec {
  const offset = options.offset ?? [0.0, 0.0];
  const tolM = options.tolM ?? 0.012;
  const weight = options.weight ?? 1.0;
  const hard = options.hard ?? true;
  const kind = options.kind ?? 'subgoal';
  if (!allFinite(offset) || !Number.isFinite(tolM) || tolM < 0.0) {
    throw new Error(`Invalid parameters for align_to_target constraint ${name}`);
  }
  const ox = offset[0];
  const oy = offset[1];

  const fn: CostFn = keypoints => {
    if (!keypointsAllFinite(keypoints)) return FAIL_CLOSED_VIOLATION;
    if (!validIndex(keypoints, sourceIdx) || !validIndex(keypoints, targetIdx)) {
      return FAIL_CLOSED_VIOLATION;
    }
    const [sx, sy] = keypoints[sourceIdx];
    const [tx, ty] = keypoints[targetIdx];
    const dist = Math.hypot(sx - (tx + ox), sy - (ty + oy));
    if (!Number.isFinite(dist)) return FAIL_CLOSED_VIOLATION;
    return dist - tolM;
  };

  return {
    name,
    fn,
    weight,
    hard,
    kind,
    description:
      options.description ??
      `align kp[${sourceIdx}] to kp[${targetIdx}]+(${ox}, ${oy}) within ${tolM}m`,
  };
}

export function makeObstacleClearanceConstraint(
  name: string,
  bodyIdx: number,
  obstacleCenter: Point2D,
  obstacleRadiusM: number,
  options: {
    safetyMarginM?: number;
    weight?: number;
    hard?: boolean;
    kind?: ConstraintKind;
    description?: string;
  } = {},
): ConstraintSpec {
  const safetyMarginM = options.safetyMarginM ?? 0.02;
  const weight = options.weight ?? 1.0;
  const hard = options.hard ?? true;
  const kind = options.kind ?? 'path';
  if (
    !allFinite(obstacleCenter) ||
    !Number.isFinite(obstacleRadiusM) ||
    obstacleRadiusM < 0.0 ||
    !Number.isFinite(safetyMarginM) ||
    safetyMarginM < 0.0
  ) {
    throw new Error(`Invalid parameters for obstacle_clearance constraint ${name}`);
  }
  const [cx, cy] = obstacleCenter;
  const requiredDist = obstacleRadiusM + safetyMarginM;

  const fn: CostFn = keypoints => {
    if (!keypointsAllFinite(keypoints)) return FAIL_CLOSED_VIOLATION;
    if (!validIndex(keypoints, bodyIdx)) return FAIL_CLOSED_VIOLATION;
    const [bx, by] = keypoints[bodyIdx];
    const dist = Math.hypot(bx - cx, by - cy);
    if (!Number.isFinite(dist)) return FAIL_CLOSED_VIOLATION;
    return requiredDist - dist;
  };

  return {
    name,
    fn,
    weight,
    hard,
    kind,
    description:
      options.description ??
      `keep kp[${bodyIdx}] >= ${requiredDist.toFixed(3)}m from obstacle (${cx}, ${cy})`,
  };
}

export function makeKeepLevelUprightConstraint(
  name: string,
  baseIdx: number,
  topIdx: number,
  options: {
    minCosUpright?: number;
    refAxis?: Point2D;
    minAxisNorm?: number;
    weight?: number;
    hard?: boolean;
    kind?: ConstraintKind;
    description?: string;
  } = {},
): ConstraintSpec {
  const minCosUpright = options.minCosUpright ?? 0.94;
  const refAxis = options.refAxis ?? [0.0, 1.0];
  const minAxisNorm = options.minAxisNorm ?? 1e-6;
  const weight = options.weight ?? 1.0;
  const hard = options.hard ?? true;
  const kind = options.kind ?? 'path';
  const refNorm = Math.hypot(refAxis[0], refAxis[1]);
  if (
    !allFinite(refAxis) ||
    refNorm < minAxisNorm ||
    !Number.isFinite(minCosUpright) ||
    minCosUpright < -1.0 ||
    minCosUpright > 1.0
  ) {
    throw new Error(`Invalid parameters for keep_level_upright constraint ${name}`);
  }
  const rx = refAxis[0] / refNorm;
  const ry = refAxis[1] / refNorm;

  const fn: CostFn = keypoints => {
    if (!keypointsAllFinite(keypoints)) return FAIL_CLOSED_VIOLATION;
    if (!validIndex(keypoints, baseIdx) || !validIndex(keypoints, topIdx)) {
      return FAIL_CLOSED_VIOLATION;
    }
    const ax = keypoints[topIdx][0] - keypoints[baseIdx][0];
    const ay = keypoints[topIdx][1] - keypoints[baseIdx][1];
    const norm = Math.hypot(ax, ay);
    if (!Number.isFinite(norm) || norm < minAxisNorm) return FAIL_CLOSED_VIOLATION;
    const cosTilt = (ax / norm) * rx + (ay / norm) * ry;
    if (!Number.isFinite(cosTilt)) return FAIL_CLOSED_VIOLATION;
    return minCosUpright - cosTilt;
  };

  return {
    name,
    fn,
    weight,
    hard,
    kind,
    description:
      options.description ??
      `keep axis kp[${baseIdx}]->kp[${topIdx}] cos >= ${minCosUpright.toFixed(3)}`,
  };
}

export function makeKeypointDistanceConstraint(
  name: string,
  idxA: number,
  idxB: number,
  maxDistM: number,
  options: {
    weight?: number;
    hard?: boolean;
    kind?: ConstraintKind;
    description?: string;
  } = {},
): ConstraintSpec {
  const weight = options.weight ?? 1.0;
  const hard = options.hard ?? true;
  const kind = options.kind ?? 'invariant';
  if (!Number.isFinite(maxDistM) || maxDistM < 0.0) {
    throw new Error(`Invalid max_dist_m for constraint ${name}`);
  }

  const fn: CostFn = keypoints => {
    if (!keypointsAllFinite(keypoints)) return FAIL_CLOSED_VIOLATION;
    if (!validIndex(keypoints, idxA) || !validIndex(keypoints, idxB)) {
      return FAIL_CLOSED_VIOLATION;
    }
    const [ax, ay] = keypoints[idxA];
    const [bx, by] = keypoints[idxB];
    const dist = Math.hypot(ax - bx, ay - by);
    if (!Number.isFinite(dist)) return FAIL_CLOSED_VIOLATION;
    return dist - maxDistM;
  };

  return {
    name,
    fn,
    weight,
    hard,
    kind,
    description: options.description ?? `keep ||kp[${idxA}] - kp[${idxB}]|| <= ${maxDistM.toFixed(3)}m`,
  };
}

export function evaluateRawConstraint(spec: ConstraintSpec, keypoints: Keypoints): number | null {
  if (!keypointsAllFinite(keypoints)) return null;
  let raw: number;
  try {
    raw = spec.fn(keypoints);
  } catch {
    return null;
  }
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return null;
  }
  return raw;
}

export function evaluateConstraints(
  specs: readonly ConstraintSpec[],
  keypoints: Keypoints,
): {values: Record<string, number>; failed: string[]} {
  const values: Record<string, number> = {};
  const failed: string[] = [];
  if (!keypointsAllFinite(keypoints)) {
    return {values, failed: specs.map(s => s.name)};
  }
  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    const val = evaluateRawConstraint(spec, keypoints);
    if (val === null) {
      failed.push(spec.name);
    } else {
      values[spec.name] = val;
    }
  }
  return {values, failed};
}

// ============================================================================
// optimizer.py 1:1 mirror
// ============================================================================

function validatePoseAndBounds(pose: Pose2D, bounds: WorkspaceBounds2D): boolean {
  return poseIsFinite(pose) && boundsIsValid(bounds);
}

function subgoalResidualVector(
  pose: Pose2D,
  qRef: Pose2D,
  keypoints0: Keypoints,
  pose0: Pose2D,
  attachedIndices: readonly number[],
  constraints: readonly ConstraintSpec[],
  config: SolverConfig,
): {res: number[]; rawVals: Record<string, number>; obj: number} | null {
  if (!poseIsFinite(pose)) return null;
  const kp = propagateAttachedKeypoints(keypoints0, pose0, pose, attachedIndices);
  const {values: rawVals, failed} = evaluateConstraints(constraints, kp);
  if (failed.length > 0) return null;

  const res: number[] = [];
  for (let i = 0; i < constraints.length; i++) {
    const spec = constraints[i];
    const val = rawVals[spec.name];
    res.push(val > 0.0 ? Math.sqrt(spec.weight) * val : 0.0);
  }

  const delta = poseDelta(pose, qRef);
  for (let j = 0; j < 3; j++) {
    res.push(Math.sqrt(config.regWeight * config.regScales[j]) * delta[j]);
  }

  let sumSq = 0.0;
  for (let i = 0; i < res.length; i++) sumSq += res[i] * res[i];
  const obj = 0.5 * sumSq;
  if (!Number.isFinite(obj)) return null;
  return {res, rawVals, obj};
}

export function activeSubgoalJacobian(
  pose: Pose2D,
  qRef: Pose2D,
  keypoints0: Keypoints,
  pose0: Pose2D,
  attachedIndices: readonly number[],
  constraints: readonly ConstraintSpec[],
  config: SolverConfig,
): {jac: number[][]; res: number[]; rawVals: Record<string, number>; obj: number} | null {
  const base = subgoalResidualVector(
    pose,
    qRef,
    keypoints0,
    pose0,
    attachedIndices,
    constraints,
    config,
  );
  if (base === null) return null;
  const {res, rawVals, obj} = base;
  const nRows = res.length;
  const jac: number[][] = Array.from({length: nRows}, () => [0.0, 0.0, 0.0]);
  const h = config.fdEps;
  const qArr: [number, number, number] = [pose.x, pose.y, pose.theta];

  for (let j = 0; j < 3; j++) {
    const plusArr: [number, number, number] = [qArr[0], qArr[1], qArr[2]];
    const minusArr: [number, number, number] = [qArr[0], qArr[1], qArr[2]];
    plusArr[j] += h;
    minusArr[j] -= h;
    const qPlus: Pose2D = {x: plusArr[0], y: plusArr[1], theta: plusArr[2]};
    const qMinus: Pose2D = {x: minusArr[0], y: minusArr[1], theta: minusArr[2]};

    const kpPlus = propagateAttachedKeypoints(keypoints0, pose0, qPlus, attachedIndices);
    const kpMinus = propagateAttachedKeypoints(keypoints0, pose0, qMinus, attachedIndices);
    const evalPlus = evaluateConstraints(constraints, kpPlus);
    const evalMinus = evaluateConstraints(constraints, kpMinus);
    if (evalPlus.failed.length > 0 || evalMinus.failed.length > 0) return null;

    for (let i = 0; i < constraints.length; i++) {
      const spec = constraints[i];
      if (rawVals[spec.name] > 0.0) {
        const deriv = (evalPlus.values[spec.name] - evalMinus.values[spec.name]) / (2.0 * h);
        if (!Number.isFinite(deriv)) return null;
        jac[i][j] = Math.sqrt(spec.weight) * deriv;
      }
    }
  }

  const regOffset = constraints.length;
  for (let j = 0; j < 3; j++) {
    jac[regOffset + j][j] = Math.sqrt(config.regWeight * config.regScales[j]);
  }
  return {jac, res, rawVals, obj};
}

function buildResiduals(
  constraints: readonly ConstraintSpec[],
  rawVals: Record<string, number>,
  nodeIndex: number | null = null,
): {residuals: ConstraintResidual[]; maxHard: number} {
  const residuals: ConstraintResidual[] = [];
  let maxHard = Number.NEGATIVE_INFINITY;
  let hasHard = false;
  for (let i = 0; i < constraints.length; i++) {
    const spec = constraints[i];
    const val = rawVals[spec.name];
    residuals.push({
      name: spec.name,
      kind: spec.kind,
      hard: spec.hard,
      residual: val,
      nodeIndex,
    });
    if (spec.hard) {
      hasHard = true;
      if (val > maxHard) maxHard = val;
    }
  }
  return {residuals, maxHard: hasHard ? maxHard : -1.0};
}

interface SingleSubgoalRun {
  readonly pose: Pose2D;
  readonly objective: number;
  readonly maxHardViolation: number;
  readonly residuals: readonly ConstraintResidual[];
  readonly iterations: number;
  readonly stationary: boolean;
  readonly hitMaxIter: boolean;
  readonly nonFinite: boolean;
  readonly lmLambdaFinal: number;
  readonly costHistory: readonly number[];
  readonly reason: string;
  readonly snapshots: readonly SubgoalIterationSnapshot[];
}

function solveSubgoalSingle(
  qInit: Pose2D,
  qRef: Pose2D,
  keypoints0: Keypoints,
  pose0: Pose2D,
  attachedIndices: readonly number[],
  constraints: readonly ConstraintSpec[],
  bounds: WorkspaceBounds2D,
  config: SolverConfig,
): SingleSubgoalRun {
  let q = boundsClip(bounds, qInit);
  let lam = config.lmInit;
  const costHistory: number[] = [];
  const snapshots: SubgoalIterationSnapshot[] = [];
  let stationary = false;
  let hitMaxIter = false;
  let reason = 'max_iter';

  const evalCur = activeSubgoalJacobian(
    q,
    qRef,
    keypoints0,
    pose0,
    attachedIndices,
    constraints,
    config,
  );
  if (evalCur === null) {
    return {
      pose: q,
      objective: Number.NaN,
      maxHardViolation: Number.NaN,
      residuals: [],
      iterations: 0,
      stationary: false,
      hitMaxIter: false,
      nonFinite: true,
      lmLambdaFinal: lam,
      costHistory: [],
      reason: 'non_finite_evaluation',
      snapshots: [],
    };
  }

  let {jac, res, rawVals, obj} = evalCur;
  costHistory.push(obj);
  const initBuilt = buildResiduals(constraints, rawVals);
  snapshots.push({
    iter: 0,
    pose: q,
    objective: obj,
    maxHardViolation: initBuilt.maxHard,
    residuals: initBuilt.residuals,
    lmLambda: lam,
  });
  let iters = 0;

  for (let it = 1; it <= config.maxIter; it++) {
    iters = it;
    const nRows = res.length;
    const jtj: number[][] = [
      [0.0, 0.0, 0.0],
      [0.0, 0.0, 0.0],
      [0.0, 0.0, 0.0],
    ];
    const grad: number[] = [0.0, 0.0, 0.0];
    for (let rIdx = 0; rIdx < nRows; rIdx++) {
      const row = jac[rIdx];
      const rv = res[rIdx];
      for (let i = 0; i < 3; i++) {
        const ri = row[i];
        if (ri === 0.0) continue;
        grad[i] += ri * rv;
        for (let j = 0; j < 3; j++) {
          jtj[i][j] += ri * row[j];
        }
      }
    }

    if (!allFinite(grad)) {
      return {
        pose: q,
        objective: obj,
        maxHardViolation: Number.NaN,
        residuals: [],
        iterations: iters,
        stationary: false,
        hitMaxIter: false,
        nonFinite: true,
        lmLambdaFinal: lam,
        costHistory,
        reason: 'non_finite_gradient',
        snapshots,
      };
    }

    if (vecNorm(grad) <= config.gradTol) {
      stationary = true;
      reason = 'grad_tol';
      break;
    }

    const diagScale = [
      Math.max(jtj[0][0], 1.0),
      Math.max(jtj[1][1], 1.0),
      Math.max(jtj[2][2], 1.0),
    ];
    let accepted = false;
    let stepTooSmall = false;

    for (let retry = 0; retry < config.lmMaxRetries; retry++) {
      const damped: number[][] = [
        [jtj[0][0], jtj[0][1], jtj[0][2]],
        [jtj[1][0], jtj[1][1], jtj[1][2]],
        [jtj[2][0], jtj[2][1], jtj[2][2]],
      ];
      for (let i = 0; i < 3; i++) {
        damped[i][i] += lam * diagScale[i];
      }
      let dq: number[];
      try {
        dq = solveLinearSystem(damped, [-grad[0], -grad[1], -grad[2]]);
      } catch {
        lam = Math.min(config.lmMax, lam * config.lmGrow);
        continue;
      }

      if (vecNorm(dq) <= config.stepTol) {
        stepTooSmall = true;
        break;
      }

      let alpha = 1.0;
      for (let ls = 0; ls < config.armijoMaxSteps; ls++) {
        const trial = boundsClip(bounds, {
          x: q.x + alpha * dq[0],
          y: q.y + alpha * dq[1],
          theta: q.theta + alpha * dq[2],
        });
        const actualDx = poseDelta(trial, q);
        const actualNorm = vecNorm(actualDx);
        if (actualNorm <= config.stepTol * 0.5) {
          break;
        }
        const dirDeriv = vecDot(grad, actualDx);
        const trialEval = subgoalResidualVector(
          trial,
          qRef,
          keypoints0,
          pose0,
          attachedIndices,
          constraints,
          config,
        );
        if (trialEval === null) {
          alpha *= 0.5;
          continue;
        }
        const rhs = obj + config.armijoC1 * Math.min(dirDeriv, 0.0);
        if (trialEval.obj < obj && trialEval.obj <= rhs) {
          const deltaCost = obj - trialEval.obj;
          q = trial;
          lam = Math.max(config.lmMin, lam / config.lmShrink);
          const evalNext = activeSubgoalJacobian(
            q,
            qRef,
            keypoints0,
            pose0,
            attachedIndices,
            constraints,
            config,
          );
          if (evalNext === null) {
            return {
              pose: q,
              objective: trialEval.obj,
              maxHardViolation: Number.NaN,
              residuals: [],
              iterations: iters,
              stationary: false,
              hitMaxIter: false,
              nonFinite: true,
              lmLambdaFinal: lam,
              costHistory,
              reason: 'non_finite_evaluation',
              snapshots,
            };
          }
          jac = evalNext.jac;
          res = evalNext.res;
          rawVals = evalNext.rawVals;
          obj = evalNext.obj;
          costHistory.push(obj);
          const stepBuilt = buildResiduals(constraints, rawVals);
          snapshots.push({
            iter: it,
            pose: q,
            objective: obj,
            maxHardViolation: stepBuilt.maxHard,
            residuals: stepBuilt.residuals,
            lmLambda: lam,
          });
          accepted = true;
          if (deltaCost <= config.costTol * Math.max(1.0, obj) && actualNorm <= 1e-4) {
            stationary = true;
            reason = 'cost_tol_stationary';
          }
          break;
        }
        alpha *= 0.5;
      }

      if (accepted) break;
      lam = Math.min(config.lmMax, lam * config.lmGrow);
      if (lam >= config.lmMax) {
        stepTooSmall = true;
        break;
      }
    }

    if (stationary) break;
    if (stepTooSmall && !accepted) {
      stationary = true;
      reason = 'lm_stalled_stationary';
      break;
    }
    if (it === config.maxIter) {
      hitMaxIter = true;
      reason = 'max_iter';
    }
  }

  const finalBuilt = buildResiduals(constraints, rawVals);
  return {
    pose: q,
    objective: obj,
    maxHardViolation: finalBuilt.maxHard,
    residuals: finalBuilt.residuals,
    iterations: iters,
    stationary,
    hitMaxIter,
    nonFinite: false,
    lmLambdaFinal: lam,
    costHistory,
    reason,
    snapshots,
  };
}

function roundKey(value: number): number {
  const scaled = Math.round(value * 1e9);
  return scaled === 0 ? 0 : scaled;
}

export function defaultSubgoalStarts(
  qInit: Pose2D,
  qRef: Pose2D,
  bounds: WorkspaceBounds2D,
): Pose2D[] {
  const xSpan = bounds.xMax - bounds.xMin;
  const ySpan = bounds.yMax - bounds.yMin;
  const dx = Math.max(0.08, 0.16 * xSpan);
  const dy = Math.max(0.08, 0.18 * ySpan);
  const candidates: Pose2D[] = [
    qInit,
    qRef,
    {x: qInit.x, y: qInit.y + dy, theta: 0.0},
    {x: qInit.x, y: qInit.y - dy, theta: 0.0},
    {x: qInit.x + dx, y: qInit.y + dy, theta: 0.0},
    {x: qInit.x - dx, y: qInit.y + dy, theta: 0.0},
    {x: 0.5 * (bounds.xMin + bounds.xMax), y: bounds.yMin + 0.72 * ySpan, theta: 0.0},
    {x: 0.5 * (bounds.xMin + bounds.xMax), y: bounds.yMin + 0.25 * ySpan, theta: 0.0},
  ];
  const unique: Pose2D[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < candidates.length; i++) {
    const clipped = boundsClip(bounds, candidates[i]);
    const key = `${roundKey(clipped.x)},${roundKey(clipped.y)},${roundKey(clipped.theta)}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(clipped);
    }
  }
  return unique;
}

export function solveSubgoal(
  constraints: readonly ConstraintSpec[],
  keypoints0: Keypoints,
  pose0: Pose2D,
  qRef: Pose2D,
  bounds: WorkspaceBounds2D,
  options: {
    qInit?: Pose2D;
    attachedIndices?: readonly number[];
    initialGuesses?: readonly Pose2D[];
    config?: SolverConfig;
  } = {},
): SubgoalSolveResult {
  const cfg = options.config ?? DEFAULT_SOLVER_CONFIG;
  const startQ = options.qInit ?? qRef;
  const attachedIndices = options.attachedIndices ?? [];

  if (
    !keypointsAllFinite(keypoints0) ||
    !validatePoseAndBounds(pose0, bounds) ||
    !validatePoseAndBounds(qRef, bounds) ||
    !validatePoseAndBounds(startQ, bounds) ||
    !allFinite(cfg.regScales) ||
    !Number.isFinite(cfg.epsFeas) ||
    !Number.isFinite(cfg.regWeight) ||
    cfg.maxIter < 1
  ) {
    return {
      status: STATUS_INVALID_NAN,
      safeToExecute: false,
      pose: null,
      objective: null,
      maxHardViolation: null,
      residuals: [],
      conflictingConstraints: [],
      iterations: 0,
      startsEvaluated: 0,
      selectedStartIndex: null,
      lmLambdaFinal: null,
      costHistory: [],
      reason: 'Non-finite input pose/keypoints/bounds or invalid solver config.',
      diagnosticPose: null,
      startSeeds: [],
      snapshots: [],
    };
  }

  let starts: Pose2D[];
  if (options.initialGuesses !== undefined) {
    starts = [...options.initialGuesses];
    if (starts.length === 0 || starts.some(p => !poseIsFinite(p))) {
      return {
        status: STATUS_INVALID_NAN,
        safeToExecute: false,
        pose: null,
        objective: null,
        maxHardViolation: null,
        residuals: [],
        conflictingConstraints: [],
        iterations: 0,
        startsEvaluated: 0,
        selectedStartIndex: null,
        lmLambdaFinal: null,
        costHistory: [],
        reason: 'Empty or non-finite initial_guesses.',
        diagnosticPose: null,
        startSeeds: starts,
        snapshots: [],
      };
    }
  } else {
    starts = defaultSubgoalStarts(startQ, qRef, bounds);
  }

  const runs: Array<{idx: number; run: SingleSubgoalRun}> = [];
  for (let idx = 0; idx < starts.length; idx++) {
    const run = solveSubgoalSingle(
      starts[idx],
      qRef,
      keypoints0,
      pose0,
      attachedIndices,
      constraints,
      bounds,
      cfg,
    );
    if (run.nonFinite) {
      return {
        status: STATUS_INVALID_NAN,
        safeToExecute: false,
        pose: null,
        objective: null,
        maxHardViolation: null,
        residuals: [],
        conflictingConstraints: [],
        iterations: run.iterations,
        startsEvaluated: idx + 1,
        selectedStartIndex: idx,
        lmLambdaFinal: run.lmLambdaFinal,
        costHistory: run.costHistory,
        reason: `Non-finite constraint evaluation or gradient (${run.reason}).`,
        diagnosticPose: run.pose,
        startSeeds: starts,
        snapshots: run.snapshots,
      };
    }
    runs.push({idx, run});
  }

  const feasible = runs.filter(item => item.run.maxHardViolation <= cfg.epsFeas);
  if (feasible.length > 0) {
    feasible.sort((a, b) => a.run.objective - b.run.objective || a.idx - b.idx);
    const {idx: bestIdx, run: best} = feasible[0];
    return {
      status: STATUS_CONVERGED,
      safeToExecute: true,
      pose: best.pose,
      objective: best.objective,
      maxHardViolation: best.maxHardViolation,
      residuals: best.residuals,
      conflictingConstraints: [],
      iterations: best.iterations,
      startsEvaluated: runs.length,
      selectedStartIndex: bestIdx,
      lmLambdaFinal: best.lmLambdaFinal,
      costHistory: best.costHistory,
      reason: `Converged with all hard constraints <= ${cfg.epsFeas.toExponential(1)} (${best.reason}).`,
      diagnosticPose: best.pose,
      startSeeds: starts,
      snapshots: best.snapshots,
    };
  }

  runs.sort(
    (a, b) =>
      a.run.maxHardViolation - b.run.maxHardViolation ||
      a.run.objective - b.run.objective ||
      a.idx - b.idx,
  );
  const {idx: bestIdx, run: best} = runs[0];
  const conflicts = best.residuals
    .filter(r => r.hard && r.residual > cfg.epsFeas)
    .sort((a, b) => b.residual - a.residual || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const status: SolveStatus =
    !best.stationary && best.hitMaxIter ? STATUS_MAX_ITER : STATUS_INFEASIBLE;
  const reason =
    status === STATUS_MAX_ITER
      ? `Exceeded max_iter=${cfg.maxIter} before satisfying hard constraints.`
      : `All ${runs.length} starts stalled at infeasible local optimum (${best.reason}); conflicting constraints identified.`;

  return {
    status,
    safeToExecute: false,
    pose: null,
    objective: best.objective,
    maxHardViolation: best.maxHardViolation,
    residuals: best.residuals,
    conflictingConstraints: conflicts,
    iterations: best.iterations,
    startsEvaluated: runs.length,
    selectedStartIndex: bestIdx,
    lmLambdaFinal: best.lmLambdaFinal,
    costHistory: best.costHistory,
    reason,
    diagnosticPose: best.pose,
    startSeeds: starts,
    snapshots: best.snapshots,
  };
}

export function interpolatePose(a: Pose2D, b: Pose2D, s: number): Pose2D {
  const [dx, dy, dtheta] = poseDelta(b, a);
  return {
    x: a.x + s * dx,
    y: a.y + s * dy,
    theta: wrapAngle(a.theta + s * dtheta),
  };
}

export function generatePathCandidates(
  qStart: Pose2D,
  qGoal: Pose2D,
  numSegments: number,
  bounds: WorkspaceBounds2D,
  detourAmplitudes: readonly number[] = [0.20, 0.34],
): Array<{label: string; nodes: Pose2D[]}> {
  const dx = qGoal.x - qStart.x;
  const dy = qGoal.y - qStart.y;
  const dist = Math.hypot(dx, dy);
  const nx = dist < 1e-9 ? 0.0 : -dy / dist;
  const ny = dist < 1e-9 ? 1.0 : dx / dist;

  const build = (amp: number): Pose2D[] => {
    const nodes: Pose2D[] = [];
    for (let m = 0; m <= numSegments; m++) {
      const t = m / numSegments;
      const base = interpolatePose(qStart, qGoal, t);
      if (m === 0 || m === numSegments || amp === 0.0) {
        nodes.push(base);
      } else {
        const offset = amp * Math.sin(Math.PI * t);
        nodes.push(
          boundsClip(bounds, {
            x: base.x + offset * nx,
            y: base.y + offset * ny,
            theta: base.theta,
          }),
        );
      }
    }
    return nodes;
  };

  const candidates: Array<{label: string; nodes: Pose2D[]}> = [
    {label: 'straight', nodes: build(0.0)},
  ];
  for (let i = 0; i < detourAmplitudes.length; i++) {
    const amp = detourAmplitudes[i];
    candidates.push({label: `detour_left_${amp.toFixed(2)}`, nodes: build(Math.abs(amp))});
    candidates.push({label: `detour_right_${amp.toFixed(2)}`, nodes: build(-Math.abs(amp))});
  }
  return candidates;
}

function summarizeWorstByName(
  constraints: readonly ConstraintSpec[],
  nodeRaws: readonly Record<string, number>[],
  midRaws: readonly Record<string, number>[],
  endpointStart: Record<string, number>,
  endpointGoal: Record<string, number>,
): ConstraintResidual[] {
  const out: ConstraintResidual[] = [];
  for (let c = 0; c < constraints.length; c++) {
    const spec = constraints[c];
    let worst = Number.NEGATIVE_INFINITY;
    let worstNode: number | null = 0;
    const consider = (val: number | undefined, nodeIdx: number) => {
      if (val !== undefined && val > worst) {
        worst = val;
        worstNode = nodeIdx;
      }
    };
    consider(endpointStart[spec.name], 0);
    for (let i = 0; i < nodeRaws.length; i++) consider(nodeRaws[i][spec.name], i + 1);
    for (let s = 0; s < midRaws.length; s++) consider(midRaws[s][spec.name], s + 1);
    consider(endpointGoal[spec.name], nodeRaws.length + 1);
    out.push({
      name: spec.name,
      kind: spec.kind,
      hard: spec.hard,
      residual: worst === Number.NEGATIVE_INFINITY ? -1.0 : worst,
      nodeIndex: worstNode,
    });
  }
  return out;
}

function checkSegmentViolations(
  trajectory: readonly Pose2D[],
  keypoints0: Keypoints,
  pose0: Pose2D,
  attachedIndices: readonly number[],
  constraints: readonly ConstraintSpec[],
  config: SolverConfig,
): {
  maxHard: number;
  violated: ConstraintResidual[];
  worstByName: ConstraintResidual[];
  subsamplePoints: SubsampleViolationPoint[];
} | null {
  let maxHard = -1.0;
  const violated: ConstraintResidual[] = [];
  const subsamplePoints: SubsampleViolationPoint[] = [];
  const worstValByName = new Map<string, {val: number; nodeIndex: number}>();
  const subsamples = Math.max(1, config.segmentSubsamples);

  for (let m = 0; m < trajectory.length - 1; m++) {
    const a = trajectory[m];
    const b = trajectory[m + 1];
    const steps = m === trajectory.length - 2 ? subsamples + 1 : subsamples;
    for (let sIdx = 0; sIdx < steps; sIdx++) {
      const s = sIdx / subsamples;
      const qSample = interpolatePose(a, b, s);
      const kp = propagateAttachedKeypoints(keypoints0, pose0, qSample, attachedIndices);
      const {values: rawVals, failed} = evaluateConstraints(constraints, kp);
      if (failed.length > 0) return null;
      const nodeIdx = s === 0.0 ? m : m + 1;
      for (let i = 0; i < constraints.length; i++) {
        const spec = constraints[i];
        const val = rawVals[spec.name];
        const prev = worstValByName.get(spec.name);
        if (!prev || val > prev.val) {
          worstValByName.set(spec.name, {val, nodeIndex: nodeIdx});
        }
        if (spec.hard && val > maxHard) {
          maxHard = val;
        }
        if (spec.hard && val > config.epsFeas) {
          violated.push({
            name: spec.name,
            kind: spec.kind,
            hard: true,
            residual: val,
            nodeIndex: nodeIdx,
          });
          if (s > 0.0 && s < 1.0) {
            subsamplePoints.push({
              segIndex: m,
              s,
              nodeIndex: nodeIdx,
              constraintName: spec.name,
              residual: val,
              bodyPos: kp[KP_BODY],
              spoutPos: kp[KP_SPOUT],
              pose: qSample,
            });
          }
        }
      }
    }
  }

  const worstByKey = new Map<string, ConstraintResidual>();
  for (let i = 0; i < violated.length; i++) {
    const item = violated[i];
    const key = `${item.name}|${item.nodeIndex ?? ''}`;
    const existing = worstByKey.get(key);
    if (!existing || item.residual > existing.residual) {
      worstByKey.set(key, item);
    }
  }
  const sortedViol = Array.from(worstByKey.values()).sort(
    (a, b) =>
      b.residual - a.residual ||
      (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) ||
      (a.nodeIndex ?? 0) - (b.nodeIndex ?? 0),
  );
  const worstByName: ConstraintResidual[] = constraints.map(spec => {
    const rec = worstValByName.get(spec.name);
    return {
      name: spec.name,
      kind: spec.kind,
      hard: spec.hard,
      residual: rec ? rec.val : -1.0,
      nodeIndex: rec ? rec.nodeIndex : null,
    };
  });
  return {maxHard, violated: sortedViol, worstByName, subsamplePoints};
}

function pathResidualVector(
  nodes: readonly Pose2D[],
  keypoints0: Keypoints,
  pose0: Pose2D,
  attachedIndices: readonly number[],
  constraints: readonly ConstraintSpec[],
  config: SolverConfig,
): {
  res: number[];
  nodeRaws: Record<string, number>[];
  midRaws: Record<string, number>[];
  obj: number;
} | null {
  const mTotal = nodes.length - 1;
  const res: number[] = [];
  const nodeRaws: Record<string, number>[] = new Array(mTotal - 1);
  const midRaws: Record<string, number>[] = new Array(mTotal);
  const pScale = config.pathConstraintScale;

  // Interior waypoint constraints (nodes 1..M-1).
  for (let idx = 1; idx < mTotal; idx++) {
    const kp = propagateAttachedKeypoints(keypoints0, pose0, nodes[idx], attachedIndices);
    const {values: rawVals, failed} = evaluateConstraints(constraints, kp);
    if (failed.length > 0) return null;
    nodeRaws[idx - 1] = rawVals;
    for (let c = 0; c < constraints.length; c++) {
      const spec = constraints[c];
      const val = rawVals[spec.name];
      res.push(val > 0.0 ? Math.sqrt(spec.weight * pScale) * val : 0.0);
    }
  }

  // Segment midpoint constraints (s=0.5) to prevent chord tunneling across disks.
  if (config.enableMidpointConstraints) {
    for (let seg = 0; seg < mTotal; seg++) {
      const midPose = interpolatePose(nodes[seg], nodes[seg + 1], 0.5);
      const kpMid = propagateAttachedKeypoints(keypoints0, pose0, midPose, attachedIndices);
      const {values: rawMid, failed: failedMid} = evaluateConstraints(constraints, kpMid);
      if (failedMid.length > 0) return null;
      midRaws[seg] = rawMid;
      for (let c = 0; c < constraints.length; c++) {
        const spec = constraints[c];
        const val = rawMid[spec.name];
        res.push(val > 0.0 ? Math.sqrt(spec.weight * pScale) * val : 0.0);
      }
    }
  } else {
    // Ablation mode: deactivate midpoint residuals & Jacobian rows identically to doc §3.2.
    for (let seg = 0; seg < mTotal; seg++) {
      midRaws[seg] = {};
      for (let c = 0; c < constraints.length; c++) {
        res.push(0.0);
      }
    }
  }

  // First-order smoothness (velocity) across all M segments.
  const wVel = Math.sqrt(config.smoothVelWeight);
  for (let seg = 0; seg < mTotal; seg++) {
    const deltas = poseDelta(nodes[seg + 1], nodes[seg]);
    for (let j = 0; j < 3; j++) {
      res.push(wVel * Math.sqrt(config.regScales[j]) * deltas[j]);
    }
  }

  // Second-order smoothness (acceleration / bending) at interior nodes.
  const wAcc = Math.sqrt(config.smoothAccWeight);
  for (let idx = 1; idx < mTotal; idx++) {
    const dNext = poseDelta(nodes[idx + 1], nodes[idx]);
    const dPrev = poseDelta(nodes[idx], nodes[idx - 1]);
    for (let j = 0; j < 3; j++) {
      res.push(wAcc * Math.sqrt(config.regScales[j]) * (dNext[j] - dPrev[j]));
    }
  }

  let sumSq = 0.0;
  for (let i = 0; i < res.length; i++) sumSq += res[i] * res[i];
  const obj = 0.5 * sumSq;
  if (!Number.isFinite(obj)) return null;
  return {res, nodeRaws, midRaws, obj};
}

function pathLength(trajectory: readonly Pose2D[]): number {
  let total = 0.0;
  for (let i = 0; i < trajectory.length - 1; i++) {
    total += Math.hypot(
      trajectory[i + 1].x - trajectory[i].x,
      trajectory[i + 1].y - trajectory[i].y,
    );
  }
  return total;
}

interface SinglePathRun {
  readonly nodes: Pose2D[];
  readonly objective: number;
  readonly maxHardViolation: number;
  readonly violated: ConstraintResidual[];
  readonly worstByName: ConstraintResidual[];
  readonly subsamplePoints: SubsampleViolationPoint[];
  readonly iterations: number;
  readonly stationary: boolean;
  readonly hitMaxIter: boolean;
  readonly nonFinite: boolean;
  readonly costHistory: number[];
  readonly snapshots: PathIterationSnapshot[];
}

function solvePathSingle(
  initNodes: readonly Pose2D[],
  keypoints0: Keypoints,
  pose0: Pose2D,
  attachedIndices: readonly number[],
  constraints: readonly ConstraintSpec[],
  bounds: WorkspaceBounds2D,
  config: SolverConfig,
): SinglePathRun {
  let nodes = initNodes.map(p => ({x: p.x, y: p.y, theta: p.theta}));
  const mTotal = nodes.length - 1;
  const nInt = mTotal - 1;
  const nVars = 3 * nInt;
  const nC = constraints.length;
  const midOffset = nInt * nC;
  const velOffset = midOffset + mTotal * nC;
  const accOffset = velOffset + mTotal * 3;
  const wVel = Math.sqrt(config.smoothVelWeight);
  const wAcc = Math.sqrt(config.smoothAccWeight);
  const pScale = config.pathConstraintScale;
  const scaleRoots = [
    Math.sqrt(config.regScales[0]),
    Math.sqrt(config.regScales[1]),
    Math.sqrt(config.regScales[2]),
  ];
  const h = config.fdEps;
  let lam = config.lmInit;
  const costHistory: number[] = [];
  const snapshots: PathIterationSnapshot[] = [];
  let stationary = false;
  let hitMaxIter = false;

  const cur = pathResidualVector(nodes, keypoints0, pose0, attachedIndices, constraints, config);
  if (cur === null) {
    return {
      nodes,
      objective: Number.NaN,
      maxHardViolation: Number.NaN,
      violated: [],
      worstByName: [],
      subsamplePoints: [],
      iterations: 0,
      stationary: false,
      hitMaxIter: false,
      nonFinite: true,
      costHistory,
      snapshots,
    };
  }

  let {res, nodeRaws, midRaws, obj} = cur;
  costHistory.push(obj);
  const recordSnap = (iterNum: number, curNodes: readonly Pose2D[], curObj: number, curLam: number) => {
    const check = checkSegmentViolations(
      curNodes,
      keypoints0,
      pose0,
      attachedIndices,
      constraints,
      config,
    );
    if (check !== null) {
      snapshots.push({
        iter: iterNum,
        nodes: curNodes.map(p => ({x: p.x, y: p.y, theta: p.theta})),
        objective: curObj,
        maxHardViolation: check.maxHard,
        lmLambda: curLam,
        residualsWorstByName: check.worstByName,
        subsampleViolations: check.subsamplePoints,
      });
    } else {
      const fallback = summarizeWorstByName(constraints, nodeRaws, midRaws, {}, {});
      snapshots.push({
        iter: iterNum,
        nodes: curNodes.map(p => ({x: p.x, y: p.y, theta: p.theta})),
        objective: curObj,
        maxHardViolation: Number.NaN,
        lmLambda: curLam,
        residualsWorstByName: fallback,
        subsampleViolations: [],
      });
    }
  };
  recordSnap(0, nodes, obj, lam);

  let iters = 0;

  for (let it = 1; it <= config.maxIter; it++) {
    iters = it;
    const nRows = res.length;
    const jac: number[][] = Array.from({length: nRows}, () => new Array<number>(nVars).fill(0.0));

    // Constraint block (node-local finite differences).
    for (let localI = 0; localI < nInt; localI++) {
      const node = nodes[localI + 1];
      const rawBase = nodeRaws[localI];
      let anyActive = false;
      for (let c = 0; c < nC; c++) {
        if (rawBase[constraints[c].name] > 0.0) {
          anyActive = true;
          break;
        }
      }
      if (!anyActive) continue;
      const rowBase = localI * nC;
      const qArr: [number, number, number] = [node.x, node.y, node.theta];
      for (let comp = 0; comp < 3; comp++) {
        const col = localI * 3 + comp;
        const plusArr: [number, number, number] = [qArr[0], qArr[1], qArr[2]];
        const minusArr: [number, number, number] = [qArr[0], qArr[1], qArr[2]];
        plusArr[comp] += h;
        minusArr[comp] -= h;
        const kpPlus = propagateAttachedKeypoints(
          keypoints0,
          pose0,
          {x: plusArr[0], y: plusArr[1], theta: plusArr[2]},
          attachedIndices,
        );
        const kpMinus = propagateAttachedKeypoints(
          keypoints0,
          pose0,
          {x: minusArr[0], y: minusArr[1], theta: minusArr[2]},
          attachedIndices,
        );
        const evalPlus = evaluateConstraints(constraints, kpPlus);
        const evalMinus = evaluateConstraints(constraints, kpMinus);
        if (evalPlus.failed.length > 0 || evalMinus.failed.length > 0) {
          return {
            nodes,
            objective: obj,
            maxHardViolation: Number.NaN,
            violated: [],
            worstByName: [],
            subsamplePoints: [],
            iterations: iters,
            stationary: false,
            hitMaxIter: false,
            nonFinite: true,
            costHistory,
            snapshots,
          };
        }
        for (let cI = 0; cI < nC; cI++) {
          const spec = constraints[cI];
          if (rawBase[spec.name] > 0.0) {
            const deriv = (evalPlus.values[spec.name] - evalMinus.values[spec.name]) / (2.0 * h);
            if (!Number.isFinite(deriv)) {
              return {
                nodes,
                objective: obj,
                maxHardViolation: Number.NaN,
                violated: [],
                worstByName: [],
                subsamplePoints: [],
                iterations: iters,
                stationary: false,
                hitMaxIter: false,
                nonFinite: true,
                costHistory,
                snapshots,
              };
            }
            jac[rowBase + cI][col] = Math.sqrt(spec.weight * pScale) * deriv;
          }
        }
      }
    }

    // Segment midpoint constraint block (chain rule: d(mid)/dq_m = 0.5).
    if (config.enableMidpointConstraints) {
      for (let seg = 0; seg < mTotal; seg++) {
        const rawMid = midRaws[seg];
        let anyActive = false;
        for (let c = 0; c < nC; c++) {
          if (rawMid[constraints[c].name] > 0.0) {
            anyActive = true;
            break;
          }
        }
        if (!anyActive) continue;
        const midPose = interpolatePose(nodes[seg], nodes[seg + 1], 0.5);
        const qArr: [number, number, number] = [midPose.x, midPose.y, midPose.theta];
        const rowBase = midOffset + seg * nC;
        for (let comp = 0; comp < 3; comp++) {
          const plusArr: [number, number, number] = [qArr[0], qArr[1], qArr[2]];
          const minusArr: [number, number, number] = [qArr[0], qArr[1], qArr[2]];
          plusArr[comp] += h;
          minusArr[comp] -= h;
          const kpPlus = propagateAttachedKeypoints(
            keypoints0,
            pose0,
            {x: plusArr[0], y: plusArr[1], theta: plusArr[2]},
            attachedIndices,
          );
          const kpMinus = propagateAttachedKeypoints(
            keypoints0,
            pose0,
            {x: minusArr[0], y: minusArr[1], theta: minusArr[2]},
            attachedIndices,
          );
          const evalPlus = evaluateConstraints(constraints, kpPlus);
          const evalMinus = evaluateConstraints(constraints, kpMinus);
          if (evalPlus.failed.length > 0 || evalMinus.failed.length > 0) {
            return {
              nodes,
              objective: obj,
              maxHardViolation: Number.NaN,
              violated: [],
              worstByName: [],
              subsamplePoints: [],
              iterations: iters,
              stationary: false,
              hitMaxIter: false,
              nonFinite: true,
              costHistory,
              snapshots,
            };
          }
          for (let cI = 0; cI < nC; cI++) {
            const spec = constraints[cI];
            if (rawMid[spec.name] > 0.0) {
              const deriv = (evalPlus.values[spec.name] - evalMinus.values[spec.name]) / (2.0 * h);
              if (!Number.isFinite(deriv)) {
                return {
                  nodes,
                  objective: obj,
                  maxHardViolation: Number.NaN,
                  violated: [],
                  worstByName: [],
                  subsamplePoints: [],
                  iterations: iters,
                  stationary: false,
                  hitMaxIter: false,
                  nonFinite: true,
                  costHistory,
                  snapshots,
                };
              }
              const halfWDeriv = 0.5 * Math.sqrt(spec.weight * pScale) * deriv;
              if (seg >= 1) {
                jac[rowBase + cI][(seg - 1) * 3 + comp] += halfWDeriv;
              }
              if (seg + 1 <= nInt) {
                jac[rowBase + cI][seg * 3 + comp] += halfWDeriv;
              }
            }
          }
        }
      }
    }

    // First-order smoothness block.
    for (let seg = 0; seg < mTotal; seg++) {
      const r0 = velOffset + seg * 3;
      for (let comp = 0; comp < 3; comp++) {
        const coeff = wVel * scaleRoots[comp];
        if (seg >= 1) {
          jac[r0 + comp][(seg - 1) * 3 + comp] -= coeff;
        }
        if (seg + 1 <= nInt) {
          jac[r0 + comp][seg * 3 + comp] += coeff;
        }
      }
    }

    // Second-order smoothness block.
    for (let localI = 0; localI < nInt; localI++) {
      const r0 = accOffset + localI * 3;
      for (let comp = 0; comp < 3; comp++) {
        const coeff = wAcc * scaleRoots[comp];
        jac[r0 + comp][localI * 3 + comp] -= 2.0 * coeff;
        if (localI - 1 >= 0) {
          jac[r0 + comp][(localI - 1) * 3 + comp] += coeff;
        }
        if (localI + 1 < nInt) {
          jac[r0 + comp][(localI + 1) * 3 + comp] += coeff;
        }
      }
    }

    const jtj: number[][] = Array.from({length: nVars}, () => new Array<number>(nVars).fill(0.0));
    const grad: number[] = new Array<number>(nVars).fill(0.0);
    for (let rIdx = 0; rIdx < nRows; rIdx++) {
      const row = jac[rIdx];
      const rv = res[rIdx];
      const nz: number[] = [];
      for (let c = 0; c < nVars; c++) {
        if (row[c] !== 0.0) nz.push(c);
      }
      for (let ii = 0; ii < nz.length; ii++) {
        const i = nz[ii];
        const ri = row[i];
        grad[i] += ri * rv;
        for (let jj = 0; jj < nz.length; jj++) {
          const j = nz[jj];
          jtj[i][j] += ri * row[j];
        }
      }
    }

    if (!allFinite(grad)) {
      return {
        nodes,
        objective: obj,
        maxHardViolation: Number.NaN,
        violated: [],
        worstByName: [],
        subsamplePoints: [],
        iterations: iters,
        stationary: false,
        hitMaxIter: false,
        nonFinite: true,
        costHistory,
        snapshots,
      };
    }
    if (vecNorm(grad) <= config.gradTol) {
      stationary = true;
      break;
    }

    const diagScale = new Array<number>(nVars);
    for (let i = 0; i < nVars; i++) diagScale[i] = Math.max(jtj[i][i], 1.0);
    let accepted = false;
    let stalled = false;

    for (let retry = 0; retry < config.lmMaxRetries; retry++) {
      const damped: number[][] = new Array(nVars);
      const negGrad = new Array<number>(nVars);
      for (let i = 0; i < nVars; i++) {
        damped[i] = jtj[i].slice();
        damped[i][i] += lam * diagScale[i];
        negGrad[i] = -grad[i];
      }
      let dq: number[];
      try {
        dq = solveLinearSystem(damped, negGrad);
      } catch {
        lam = Math.min(config.lmMax, lam * config.lmGrow);
        continue;
      }
      if (vecNorm(dq) <= config.stepTol) {
        stalled = true;
        break;
      }

      let alpha = 1.0;
      for (let ls = 0; ls < config.armijoMaxSteps; ls++) {
        const trialNodes: Pose2D[] = nodes.map(p => ({x: p.x, y: p.y, theta: p.theta}));
        const actualStep: number[] = [];
        for (let localI = 0; localI < nInt; localI++) {
          const baseP = nodes[localI + 1];
          const off = localI * 3;
          const tp = boundsClip(bounds, {
            x: baseP.x + alpha * dq[off],
            y: baseP.y + alpha * dq[off + 1],
            theta: baseP.theta + alpha * dq[off + 2],
          });
          trialNodes[localI + 1] = tp;
          const d = poseDelta(tp, baseP);
          actualStep.push(d[0], d[1], d[2]);
        }
        const actualNorm = vecNorm(actualStep);
        if (actualNorm <= config.stepTol * 0.5) break;
        const dirDeriv = vecDot(grad, actualStep);
        const trialEval = pathResidualVector(
          trialNodes,
          keypoints0,
          pose0,
          attachedIndices,
          constraints,
          config,
        );
        if (trialEval === null) {
          alpha *= 0.5;
          continue;
        }
        if (trialEval.obj < obj && trialEval.obj <= obj + config.armijoC1 * Math.min(dirDeriv, 0.0)) {
          const deltaCost = obj - trialEval.obj;
          nodes = trialNodes;
          res = trialEval.res;
          nodeRaws = trialEval.nodeRaws;
          midRaws = trialEval.midRaws;
          obj = trialEval.obj;
          lam = Math.max(config.lmMin, lam / config.lmShrink);
          costHistory.push(obj);
          recordSnap(it, nodes, obj, lam);
          accepted = true;
          if (deltaCost <= config.costTol * Math.max(1.0, obj) && actualNorm <= 1e-4) {
            stationary = true;
          }
          break;
        }
        alpha *= 0.5;
      }

      if (accepted) break;
      lam = Math.min(config.lmMax, lam * config.lmGrow);
      if (lam >= config.lmMax) {
        stalled = true;
        break;
      }
    }

    if (stationary) break;
    if (stalled && !accepted) {
      stationary = true;
      break;
    }
    if (it === config.maxIter) {
      hitMaxIter = true;
    }
  }

  const segCheck = checkSegmentViolations(
    nodes,
    keypoints0,
    pose0,
    attachedIndices,
    constraints,
    config,
  );
  if (segCheck === null) {
    return {
      nodes,
      objective: obj,
      maxHardViolation: Number.NaN,
      violated: [],
      worstByName: [],
      subsamplePoints: [],
      iterations: iters,
      stationary,
      hitMaxIter,
      nonFinite: true,
      costHistory,
      snapshots,
    };
  }
  return {
    nodes,
    objective: obj,
    maxHardViolation: segCheck.maxHard,
    violated: segCheck.violated,
    worstByName: segCheck.worstByName,
    subsamplePoints: segCheck.subsamplePoints,
    iterations: iters,
    stationary,
    hitMaxIter,
    nonFinite: false,
    costHistory,
    snapshots,
  };
}

function minKeypointDistToObstacle(
  trajectory: readonly Pose2D[],
  keypoints0: Keypoints,
  pose0: Pose2D,
  attachedIndices: readonly number[],
  kpIdx: number,
  center: Point2D | null,
): number | null {
  if (center === null || trajectory.length === 0) return null;
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < trajectory.length; i++) {
    const kp = propagateAttachedKeypoints(keypoints0, pose0, trajectory[i], attachedIndices);
    const d = Math.hypot(kp[kpIdx][0] - center[0], kp[kpIdx][1] - center[1]);
    if (d < best) best = d;
  }
  return Number.isFinite(best) ? best : null;
}

export function solvePath(
  qStart: Pose2D,
  qGoal: Pose2D,
  pathConstraints: readonly ConstraintSpec[],
  keypoints0: Keypoints,
  pose0: Pose2D,
  bounds: WorkspaceBounds2D,
  options: {
    numSegments?: number;
    attachedIndices?: readonly number[];
    detourAmplitudes?: readonly number[];
    candidatePaths?: readonly {label: string; nodes: readonly Pose2D[]}[];
    config?: SolverConfig;
    obstacleCenter?: Point2D | null;
  } = {},
): PathSolveResult {
  const numSegments = options.numSegments ?? 10;
  const attachedIndices = options.attachedIndices ?? [];
  const detourAmplitudes = options.detourAmplitudes ?? [0.20, 0.34];
  const cfg = options.config ?? DEFAULT_SOLVER_CONFIG;
  const obsCenter = options.obstacleCenter ?? null;

  if (
    numSegments < 2 ||
    !keypointsAllFinite(keypoints0) ||
    !validatePoseAndBounds(pose0, bounds) ||
    !validatePoseAndBounds(qStart, bounds) ||
    !validatePoseAndBounds(qGoal, bounds) ||
    !allFinite(cfg.regScales)
  ) {
    return {
      status: STATUS_INVALID_NAN,
      safeToExecute: false,
      trajectory: [],
      selectedInit: null,
      objective: null,
      maxHardViolation: null,
      pathLengthM: null,
      conflictingConstraints: [],
      iterations: 0,
      candidatesEvaluated: 0,
      costHistory: [],
      reason: 'Non-finite input pose/keypoints/bounds or invalid num_segments.',
      diagnosticTrajectory: [],
      worstResidualsByName: [],
      subsampleViolations: [],
      minBodyDistM: null,
      minSpoutDistM: null,
      snapshots: [],
    };
  }

  // Verify fixed start and goal satisfy hard path constraints before optimizing.
  const endpoints: Array<{idx: number; pose: Pose2D}> = [
    {idx: 0, pose: qStart},
    {idx: numSegments, pose: qGoal},
  ];
  for (let e = 0; e < endpoints.length; e++) {
    const ep = endpoints[e];
    const kpEp = propagateAttachedKeypoints(keypoints0, pose0, ep.pose, attachedIndices);
    const {values: rawEp, failed: failedEp} = evaluateConstraints(pathConstraints, kpEp);
    if (failedEp.length > 0) {
      return {
        status: STATUS_INVALID_NAN,
        safeToExecute: false,
        trajectory: [],
        selectedInit: null,
        objective: null,
        maxHardViolation: null,
        pathLengthM: null,
        conflictingConstraints: [],
        iterations: 0,
        candidatesEvaluated: 0,
        costHistory: [],
        reason: `Non-finite constraint evaluation at endpoint node ${ep.idx}.`,
        diagnosticTrajectory: [],
        worstResidualsByName: [],
        subsampleViolations: [],
        minBodyDistM: null,
        minSpoutDistM: null,
        snapshots: [],
      };
    }
    const epViol = pathConstraints
      .filter(s => s.hard && rawEp[s.name] > cfg.epsFeas)
      .map<ConstraintResidual>(s => ({
        name: s.name,
        kind: s.kind,
        hard: s.hard,
        residual: rawEp[s.name],
        nodeIndex: ep.idx,
      }))
      .sort((a, b) => b.residual - a.residual || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    if (epViol.length > 0) {
      const worstAll = pathConstraints.map<ConstraintResidual>(s => ({
        name: s.name,
        kind: s.kind,
        hard: s.hard,
        residual: rawEp[s.name],
        nodeIndex: ep.idx,
      }));
      return {
        status: STATUS_INFEASIBLE,
        safeToExecute: false,
        trajectory: [],
        selectedInit: null,
        objective: null,
        maxHardViolation: epViol[0].residual,
        pathLengthM: null,
        conflictingConstraints: epViol,
        iterations: 0,
        candidatesEvaluated: 0,
        costHistory: [],
        reason: `Fixed endpoint node ${ep.idx} violates hard path constraints.`,
        diagnosticTrajectory: [],
        worstResidualsByName: worstAll,
        subsampleViolations: [],
        minBodyDistM: null,
        minSpoutDistM: null,
        snapshots: [],
      };
    }
  }

  const candidates =
    options.candidatePaths !== undefined
      ? options.candidatePaths.map(c => ({
          label: c.label,
          nodes: c.nodes.map(p => ({x: p.x, y: p.y, theta: p.theta})),
        }))
      : generatePathCandidates(qStart, qGoal, numSegments, bounds, detourAmplitudes);

  if (candidates.length === 0) {
    return {
      status: STATUS_INVALID_NAN,
      safeToExecute: false,
      trajectory: [],
      selectedInit: null,
      objective: null,
      maxHardViolation: null,
      pathLengthM: null,
      conflictingConstraints: [],
      iterations: 0,
      candidatesEvaluated: 0,
      costHistory: [],
      reason: 'Empty candidate_paths.',
      diagnosticTrajectory: [],
      worstResidualsByName: [],
      subsampleViolations: [],
      minBodyDistM: null,
      minSpoutDistM: null,
      snapshots: [],
    };
  }

  const evaluated: Array<{idx: number; label: string; run: SinglePathRun}> = [];
  for (let idx = 0; idx < candidates.length; idx++) {
    const {label, nodes: initSeq} = candidates[idx];
    if (initSeq.length < 3 || initSeq.some(p => !poseIsFinite(p))) {
      return {
        status: STATUS_INVALID_NAN,
        safeToExecute: false,
        trajectory: [],
        selectedInit: label,
        objective: null,
        maxHardViolation: null,
        pathLengthM: null,
        conflictingConstraints: [],
        iterations: 0,
        candidatesEvaluated: idx + 1,
        costHistory: [],
        reason: `Candidate ${label} invalid or non-finite.`,
        diagnosticTrajectory: [],
        worstResidualsByName: [],
        subsampleViolations: [],
        minBodyDistM: null,
        minSpoutDistM: null,
        snapshots: [],
      };
    }
    const run = solvePathSingle(
      initSeq,
      keypoints0,
      pose0,
      attachedIndices,
      pathConstraints,
      bounds,
      cfg,
    );
    if (run.nonFinite) {
      return {
        status: STATUS_INVALID_NAN,
        safeToExecute: false,
        trajectory: [],
        selectedInit: label,
        objective: null,
        maxHardViolation: null,
        pathLengthM: null,
        conflictingConstraints: [],
        iterations: run.iterations,
        candidatesEvaluated: idx + 1,
        costHistory: run.costHistory,
        reason: `Non-finite value encountered while solving candidate ${label}.`,
        diagnosticTrajectory: run.nodes,
        worstResidualsByName: run.worstByName,
        subsampleViolations: run.subsamplePoints,
        minBodyDistM: null,
        minSpoutDistM: null,
        snapshots: run.snapshots,
      };
    }
    evaluated.push({idx, label, run});
  }

  const feasible = evaluated.filter(item => item.run.maxHardViolation <= cfg.epsFeas);
  if (feasible.length > 0) {
    feasible.sort((a, b) => a.run.objective - b.run.objective || a.idx - b.idx);
    const {label, run} = feasible[0];
    return {
      status: STATUS_CONVERGED,
      safeToExecute: true,
      trajectory: run.nodes,
      selectedInit: label,
      objective: run.objective,
      maxHardViolation: run.maxHardViolation,
      pathLengthM: pathLength(run.nodes),
      conflictingConstraints: [],
      iterations: run.iterations,
      candidatesEvaluated: evaluated.length,
      costHistory: run.costHistory,
      reason: `Path converged via '${label}'; all nodes and segment subsamples <= ${cfg.epsFeas.toExponential(1)}.`,
      diagnosticTrajectory: run.nodes,
      worstResidualsByName: run.worstByName,
      subsampleViolations: run.subsamplePoints,
      minBodyDistM: minKeypointDistToObstacle(run.nodes, keypoints0, pose0, attachedIndices, KP_BODY, obsCenter),
      minSpoutDistM: minKeypointDistToObstacle(run.nodes, keypoints0, pose0, attachedIndices, KP_SPOUT, obsCenter),
      snapshots: run.snapshots,
    };
  }

  evaluated.sort(
    (a, b) =>
      a.run.maxHardViolation - b.run.maxHardViolation ||
      a.run.objective - b.run.objective ||
      a.idx - b.idx,
  );
  const {label, run} = evaluated[0];
  const status: SolveStatus =
    !run.stationary && run.hitMaxIter ? STATUS_MAX_ITER : STATUS_INFEASIBLE;
  return {
    status,
    safeToExecute: false,
    trajectory: [],
    selectedInit: label,
    objective: run.objective,
    maxHardViolation: run.maxHardViolation,
    pathLengthM: null,
    conflictingConstraints: run.violated,
    iterations: run.iterations,
    candidatesEvaluated: evaluated.length,
    costHistory: run.costHistory,
    reason:
      status === STATUS_MAX_ITER
        ? `Exceeded max_iter=${cfg.maxIter} across path candidates.`
        : `No feasible collision-free path found across ${evaluated.length} candidates.`,
    diagnosticTrajectory: run.nodes,
    worstResidualsByName: run.worstByName,
    subsampleViolations: run.subsamplePoints,
    minBodyDistM: minKeypointDistToObstacle(run.nodes, keypoints0, pose0, attachedIndices, KP_BODY, obsCenter),
    minSpoutDistM: minKeypointDistToObstacle(run.nodes, keypoints0, pose0, attachedIndices, KP_SPOUT, obsCenter),
    snapshots: run.snapshots,
  };
}

// ============================================================================
// run_sandbox.py 1:1 mirror (4 optimization presets + interactive overrides)
// ============================================================================

export const KP_BODY = 0;
export const KP_SPOUT = 1;
export const KP_TOP = 2;
export const KP_CUP = 3;
export const KP_GRIP = 4;

export const ATTACHED_TEAPOT: readonly number[] = [KP_BODY, KP_SPOUT, KP_TOP];

export const DEFAULT_BOUNDS: WorkspaceBounds2D = {
  xMin: -0.10,
  xMax: 0.90,
  yMin: 0.00,
  yMax: 0.65,
  thetaMin: -0.80,
  thetaMax: 0.80,
};

export const TEAPOT_SPOUT_OFFSET: Point2D = [0.12, 0.02];
export const TEAPOT_TOP_OFFSET: Point2D = [0.00, 0.10];

export type PresetId =
  | 'nominal'
  | 'detour'
  | 'conflict-obstacle'
  | 'conflict-contradiction';

export const PRESET_ORDER: readonly PresetId[] = [
  'nominal',
  'detour',
  'conflict-obstacle',
  'conflict-contradiction',
];

export interface PlaygroundParams {
  readonly preset: PresetId;
  readonly obstacleX: number;
  readonly obstacleY: number;
  readonly obstacleRadiusM: number;
  readonly safetyMarginM: number;
  readonly enableMidpointConstraints: boolean;
}

export interface PresetSceneResult {
  readonly preset: PresetId;
  readonly hasPathStage: boolean;
  readonly hasObstacleConstraint: boolean;
  readonly start: Pose2D;
  readonly kp0: Keypoints;
  readonly cupPrimary: Point2D;
  readonly cupSecondary: Point2D | null;
  readonly targetOffset: Point2D | null;
  readonly targetTolM: number;
  readonly obstacleCenter: Point2D | null;
  readonly obstacleRadiusM: number;
  readonly safetyMarginM: number;
  readonly requiredClearanceM: number | null;
  readonly subgoal: SubgoalSolveResult;
  readonly straightOnlyPath: PathSolveResult | null;
  readonly multiInitPath: PathSolveResult | null;
  readonly minBodyDistM: number | null;
  readonly config: SolverConfig;
}

function makeSceneKeypoints(start: Pose2D, cupRim: Point2D): Keypoints {
  return [
    [start.x, start.y],
    [start.x + TEAPOT_SPOUT_OFFSET[0], start.y + TEAPOT_SPOUT_OFFSET[1]],
    [start.x + TEAPOT_TOP_OFFSET[0], start.y + TEAPOT_TOP_OFFSET[1]],
    cupRim,
    [start.x, start.y],
  ];
}

function makeUprightConstraint(): ConstraintSpec {
  return makeKeepLevelUprightConstraint('keep_teapot_upright', KP_BODY, KP_TOP, {
    minCosUpright: 0.94,
    refAxis: [0.0, 1.0],
    kind: 'path',
    description: 'Keep teapot vertical axis within ~19.95 deg of +y (teaching parameter).',
  });
}

export function createPresetParams(preset: PresetId): PlaygroundParams {
  switch (preset) {
    case 'nominal':
      return {
        preset,
        obstacleX: 0.28,
        obstacleY: 0.05,
        obstacleRadiusM: 0.05,
        safetyMarginM: 0.02,
        enableMidpointConstraints: true,
      };
    case 'detour':
      return {
        preset,
        obstacleX: 0.34,
        obstacleY: 0.22,
        obstacleRadiusM: 0.08,
        safetyMarginM: 0.025,
        enableMidpointConstraints: true,
      };
    case 'conflict-obstacle':
      return {
        preset,
        obstacleX: 0.50,
        obstacleY: 0.26,
        obstacleRadiusM: 0.09,
        safetyMarginM: 0.03,
        enableMidpointConstraints: true,
      };
    case 'conflict-contradiction':
      return {
        preset,
        obstacleX: 0.425,
        obstacleY: 0.26,
        obstacleRadiusM: 0.0,
        safetyMarginM: 0.0,
        enableMidpointConstraints: true,
      };
  }
}

export function runPresetScenario(params: PlaygroundParams): PresetSceneResult {
  const cfg: SolverConfig = {
    ...DEFAULT_SOLVER_CONFIG,
    enableMidpointConstraints: params.enableMidpointConstraints,
  };

  if (params.preset === 'nominal') {
    const start: Pose2D = {x: 0.10, y: 0.18, theta: 0.0};
    const cup: Point2D = [0.54, 0.18];
    const obsCenter: Point2D = [params.obstacleX, params.obstacleY];
    const kp0 = makeSceneKeypoints(start, cup);
    const subConstraints: ConstraintSpec[] = [
      makeAlignToTargetConstraint('spout_above_cup', KP_SPOUT, KP_CUP, {
        offset: [0.0, 0.10],
        tolM: 0.012,
        kind: 'subgoal',
      }),
      makeUprightConstraint(),
      makeObstacleClearanceConstraint('body_clear_low_vase', KP_BODY, obsCenter, params.obstacleRadiusM, {
        safetyMarginM: params.safetyMarginM,
        kind: 'path',
      }),
    ];
    const pathConstraints: ConstraintSpec[] = [
      makeUprightConstraint(),
      makeObstacleClearanceConstraint('body_clear_low_vase', KP_BODY, obsCenter, params.obstacleRadiusM, {
        safetyMarginM: params.safetyMarginM,
        kind: 'path',
      }),
      makeObstacleClearanceConstraint('spout_clear_low_vase', KP_SPOUT, obsCenter, params.obstacleRadiusM, {
        safetyMarginM: params.safetyMarginM,
        kind: 'path',
      }),
    ];
    const sub = solveSubgoal(subConstraints, kp0, start, start, DEFAULT_BOUNDS, {
      attachedIndices: ATTACHED_TEAPOT,
      config: cfg,
    });
    const goalPose = sub.pose;
    const straightOnlyPath = goalPose
      ? solvePath(start, goalPose, pathConstraints, kp0, start, DEFAULT_BOUNDS, {
          numSegments: 10,
          attachedIndices: ATTACHED_TEAPOT,
          detourAmplitudes: [],
          config: cfg,
          obstacleCenter: obsCenter,
        })
      : null;
    const multiInitPath = goalPose
      ? solvePath(start, goalPose, pathConstraints, kp0, start, DEFAULT_BOUNDS, {
          numSegments: 10,
          attachedIndices: ATTACHED_TEAPOT,
          detourAmplitudes: [0.20, 0.34],
          config: cfg,
          obstacleCenter: obsCenter,
        })
      : null;
    return {
      preset: params.preset,
      hasPathStage: true,
      hasObstacleConstraint: true,
      start,
      kp0,
      cupPrimary: cup,
      cupSecondary: null,
      targetOffset: [0.0, 0.10],
      targetTolM: 0.012,
      obstacleCenter: obsCenter,
      obstacleRadiusM: params.obstacleRadiusM,
      safetyMarginM: params.safetyMarginM,
      requiredClearanceM: params.obstacleRadiusM + params.safetyMarginM,
      subgoal: sub,
      straightOnlyPath,
      multiInitPath,
      minBodyDistM: multiInitPath?.minBodyDistM ?? null,
      config: cfg,
    };
  }

  if (params.preset === 'detour') {
    const start: Pose2D = {x: 0.10, y: 0.22, theta: 0.0};
    const cup: Point2D = [0.64, 0.22];
    const obsCenter: Point2D = [params.obstacleX, params.obstacleY];
    const kp0 = makeSceneKeypoints(start, cup);
    const pathConstraints: ConstraintSpec[] = [
      makeUprightConstraint(),
      makeObstacleClearanceConstraint('body_clear_tall_vase', KP_BODY, obsCenter, params.obstacleRadiusM, {
        safetyMarginM: params.safetyMarginM,
        kind: 'path',
      }),
      makeObstacleClearanceConstraint('spout_clear_tall_vase', KP_SPOUT, obsCenter, params.obstacleRadiusM, {
        safetyMarginM: params.safetyMarginM,
        kind: 'path',
      }),
    ];
    const subConstraints: ConstraintSpec[] = [
      makeAlignToTargetConstraint('spout_above_cup', KP_SPOUT, KP_CUP, {
        offset: [0.0, 0.10],
        tolM: 0.012,
        kind: 'subgoal',
      }),
      ...pathConstraints,
    ];
    const sub = solveSubgoal(subConstraints, kp0, start, start, DEFAULT_BOUNDS, {
      attachedIndices: ATTACHED_TEAPOT,
      config: cfg,
    });
    const goalPose = sub.pose;
    const straightOnlyPath = goalPose
      ? solvePath(start, goalPose, pathConstraints, kp0, start, DEFAULT_BOUNDS, {
          numSegments: 10,
          attachedIndices: ATTACHED_TEAPOT,
          detourAmplitudes: [],
          config: cfg,
          obstacleCenter: obsCenter,
        })
      : null;
    const multiInitPath = goalPose
      ? solvePath(start, goalPose, pathConstraints, kp0, start, DEFAULT_BOUNDS, {
          numSegments: 10,
          attachedIndices: ATTACHED_TEAPOT,
          detourAmplitudes: [0.20, 0.34],
          config: cfg,
          obstacleCenter: obsCenter,
        })
      : null;
    return {
      preset: params.preset,
      hasPathStage: true,
      hasObstacleConstraint: true,
      start,
      kp0,
      cupPrimary: cup,
      cupSecondary: null,
      targetOffset: [0.0, 0.10],
      targetTolM: 0.012,
      obstacleCenter: obsCenter,
      obstacleRadiusM: params.obstacleRadiusM,
      safetyMarginM: params.safetyMarginM,
      requiredClearanceM: params.obstacleRadiusM + params.safetyMarginM,
      subgoal: sub,
      straightOnlyPath,
      multiInitPath,
      minBodyDistM: multiInitPath?.minBodyDistM ?? null,
      config: cfg,
    };
  }

  if (params.preset === 'conflict-obstacle') {
    const start: Pose2D = {x: 0.10, y: 0.20, theta: 0.0};
    const cup: Point2D = [0.50, 0.22];
    const obsCenter: Point2D = [params.obstacleX, params.obstacleY];
    const kp0 = makeSceneKeypoints(start, cup);
    const constraints: ConstraintSpec[] = [
      makeAlignToTargetConstraint('spout_inside_cup_target', KP_SPOUT, KP_CUP, {
        offset: [0.0, 0.04],
        tolM: 0.010,
        kind: 'subgoal',
      }),
      makeObstacleClearanceConstraint('spout_clear_keepout_zone', KP_SPOUT, obsCenter, params.obstacleRadiusM, {
        safetyMarginM: params.safetyMarginM,
        kind: 'path',
      }),
      makeUprightConstraint(),
    ];
    const sub = solveSubgoal(constraints, kp0, start, start, DEFAULT_BOUNDS, {
      attachedIndices: ATTACHED_TEAPOT,
      config: cfg,
    });
    return {
      preset: params.preset,
      hasPathStage: false,
      hasObstacleConstraint: true,
      start,
      kp0,
      cupPrimary: cup,
      cupSecondary: null,
      targetOffset: [0.0, 0.04],
      targetTolM: 0.010,
      obstacleCenter: obsCenter,
      obstacleRadiusM: params.obstacleRadiusM,
      safetyMarginM: params.safetyMarginM,
      requiredClearanceM: params.obstacleRadiusM + params.safetyMarginM,
      subgoal: sub,
      straightOnlyPath: null,
      multiInitPath: null,
      minBodyDistM: null,
      config: cfg,
    };
  }

  // conflict-contradiction: no obstacle constraint in baseline.
  const start: Pose2D = {x: 0.40, y: 0.22, theta: 0.0};
  const cupLeft: Point2D = [0.25, 0.26];
  const cupRight: Point2D = [0.60, 0.26];
  const kp0: Keypoints = [
    [start.x, start.y],
    [start.x + TEAPOT_SPOUT_OFFSET[0], start.y + TEAPOT_SPOUT_OFFSET[1]],
    [start.x + TEAPOT_TOP_OFFSET[0], start.y + TEAPOT_TOP_OFFSET[1]],
    cupLeft,
    cupRight,
  ];
  const constraints: ConstraintSpec[] = [
    makeAlignToTargetConstraint('spout_at_left_cup', KP_SPOUT, KP_CUP, {
      offset: [0.0, 0.0],
      tolM: 0.012,
      kind: 'subgoal',
    }),
    makeAlignToTargetConstraint('spout_at_right_cup', KP_SPOUT, KP_GRIP, {
      offset: [0.0, 0.0],
      tolM: 0.012,
      kind: 'subgoal',
    }),
    makeUprightConstraint(),
  ];
  const sub = solveSubgoal(constraints, kp0, start, start, DEFAULT_BOUNDS, {
    attachedIndices: ATTACHED_TEAPOT,
    config: cfg,
  });
  return {
    preset: params.preset,
    hasPathStage: false,
    hasObstacleConstraint: false,
    start,
    kp0,
    cupPrimary: cupLeft,
    cupSecondary: cupRight,
    targetOffset: [0.0, 0.0],
    targetTolM: 0.012,
    obstacleCenter: null,
    obstacleRadiusM: 0,
    safetyMarginM: 0,
    requiredClearanceM: null,
    subgoal: sub,
    straightOnlyPath: null,
    multiInitPath: null,
    minBodyDistM: null,
    config: cfg,
  };
}
