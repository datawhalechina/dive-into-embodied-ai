/**
 * Pure TypeScript 1:1 mirror of
 * `codes/practices/mobile-manipulation/whole-body-ik-sandbox/{kinematics.py,simulator.py}`.
 *
 * Models an omnidirectional planar mobile base (n_b = m_b = 3) carrying a 3-link
 * planar revolute manipulator (n_a = 3), tracking a 3-DoF SE(2) end-effector pose
 * x_ee = [x_ee, y_ee, phi_ee]^T.
 *
 * Zero third-party dependencies.
 */

export const TEACHING_DISCLAIMER =
  'Synthetic deterministic planar teaching sandbox (Python 3 stdlib only, zero third-party deps). ' +
  'Models a 2D omnidirectional base (m_b=3) + 3-link planar arm (n_a=3) tracking SE(2) pose ' +
  '[x, y, phi]^T with no dynamics, collision field, or actuator lag. ' +
  'It does NOT benchmark Pinocchio, Crocoddyl, cuRobo, MoveIt 2, or NEO, and must NOT replace ' +
  '3D QP whole-body controllers, collision checking, ISO 10218-1/2:2025 risk assessment, or ' +
  'hardware E-stop/STO circuits.';

export type Matrix = number[][];
export type Vec2 = readonly [number, number];
export type Vec3 = readonly [number, number, number];
export type Vec6 = readonly [number, number, number, number, number, number];

export type ExperimentName =
  | 'fixed_base_fail'
  | 'coordinated_reach'
  | 'joint_limit_nullspace'
  | 'singularity_damping';

export const EXPERIMENT_NAMES: readonly ExperimentName[] = [
  'fixed_base_fail',
  'coordinated_reach',
  'joint_limit_nullspace',
  'singularity_damping',
] as const;

export type NullspaceVariant =
  | 'no_nullspace'
  | 'nullspace_exact_lambda0'
  | 'nullspace_damped_015';

export type SingularityVariant =
  | 'tiny_damping_1e4'
  | 'fixed_damping_010'
  | 'adaptive_damping';

export type VariantName =
  | 'fixed_base'
  | 'whole_body_6dof'
  | NullspaceVariant
  | SingularityVariant
  | 'custom';

export interface PlanarMobileManipulator {
  readonly linkLengths: Vec3;
  readonly mountXy: Vec2;
  readonly mountYaw: number;
  readonly qAMin: Vec3;
  readonly qAMax: Vec3;
  readonly xiMax: Vec6;
}

export interface LinkPositions2D {
  readonly base: Vec2;
  readonly armBase: Vec2;
  readonly joint2: Vec2;
  readonly joint3: Vec2;
  readonly ee: Vec2;
}

export interface IKVelocityResult {
  readonly xiPrimary: readonly number[];
  readonly xiNull: readonly number[];
  readonly xiTotal: readonly number[];
  readonly jPinv: Matrix;
  readonly primaryResidual: Vec3;
  readonly nullspaceLeakage: Vec3;
  readonly totalResidual: Vec3;
}

export interface SimConfig {
  readonly dtS: number;
  readonly steps: number;
  readonly kpPos: number;
  readonly kpOri: number;
  readonly weights: Vec6;
  readonly baseEnabled: boolean;
  readonly useAdaptiveDamping: boolean;
  readonly fixedDamping: number;
  readonly lambdaMax: number;
  readonly sigmaThreshold: number;
  readonly lambdaMin: number;
  readonly k0Nullspace: number;
  readonly attenuateNullspaceByDamping: boolean;
  readonly lambdaRefAttenuation: number;
  readonly preferredQA: Vec3 | null;
  readonly charLengthM: number;
  readonly posTolM: number;
  readonly oriTolRad: number;
}

export interface TraceRecord {
  readonly experiment: string;
  readonly variant: string;
  readonly step: number;
  readonly tS: number;
  readonly q: Vec6;
  readonly xEe: Vec3;
  readonly xDes: Vec3;
  readonly posErrM: number;
  readonly oriErrRad: number;
  readonly xiCmd: Vec6;
  readonly rawSatRatio: number;
  readonly saturated: boolean;
  readonly damping: number;
  readonly wRaw: number;
  readonly wScaled: number;
  readonly sigmaMinRaw: number;
  readonly condRaw: number;
  readonly nullspaceLeakNorm: number;
  readonly hLimit: number;
  readonly limitMarginMin: number;
}

export interface RolloutResult {
  readonly experiment: string;
  readonly variant: string;
  readonly baseEnabled: boolean;
  readonly converged: boolean;
  readonly convergeStep: number | null;
  readonly initialQ: Vec6;
  readonly finalQ: Vec6;
  readonly initialPosErrM: number;
  readonly finalPosErrM: number;
  readonly initialOriErrRad: number;
  readonly finalOriErrRad: number;
  readonly initialWRaw: number;
  readonly finalWRaw: number;
  readonly minWRaw: number;
  readonly finalWScaled: number;
  readonly initialSigmaMinRaw: number;
  readonly finalSigmaMinRaw: number;
  readonly minSigmaMinRaw: number;
  readonly initialHLimit: number;
  readonly finalHLimit: number;
  readonly initialLimitMarginMin: number;
  readonly finalLimitMarginMin: number;
  readonly maxRawSatRatio: number;
  readonly peakRawXiNorm: number;
  readonly peakCmdXiNorm: number;
  readonly peakGainRatio: number;
  readonly maxNullspaceLeakNorm: number;
  readonly saturationSteps: number;
  readonly totalSteps: number;
  readonly baseTravelM: number;
  readonly finalDamping: number;
  readonly maxDamping: number;
  readonly trace: readonly TraceRecord[];
}

export interface SafeRolloutOutcome {
  readonly result: RolloutResult;
  readonly singularAborted: boolean;
  readonly singularError: string | null;
}

export interface TranslationalEllipse2D {
  readonly semiMajor: number;
  readonly semiMinor: number;
  readonly angleRad: number;
}

export interface PlaygroundParams {
  readonly experiment: ExperimentName;
  readonly variant: VariantName;
  readonly qInit: Vec6;
  readonly xDes: Vec3;
  readonly dtS: number;
  readonly steps: number;
  readonly kpPos: number;
  readonly kpOri: number;
  readonly weights: Vec6;
  readonly baseEnabled: boolean;
  readonly useAdaptiveDamping: boolean;
  readonly fixedDamping: number;
  readonly lambdaMax: number;
  readonly sigmaThreshold: number;
  readonly lambdaMin: number;
  readonly k0Nullspace: number;
  readonly attenuateNullspaceByDamping: boolean;
  readonly lambdaRefAttenuation: number;
  readonly preferredQA: Vec3 | null;
}

export function clamp(val: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, val));
}

export function requireFiniteNumber(
  value: unknown,
  name: string,
  opts?: {
    minValue?: number;
    maxValue?: number;
    strictMin?: number;
    strictMax?: number;
  },
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${name} must be a finite number (got ${String(value)})`);
  }
  if (opts?.minValue !== undefined && value < opts.minValue) {
    throw new Error(`${name} must be >= ${opts.minValue} (got ${value})`);
  }
  if (opts?.maxValue !== undefined && value > opts.maxValue) {
    throw new Error(`${name} must be <= ${opts.maxValue} (got ${value})`);
  }
  if (opts?.strictMin !== undefined && value <= opts.strictMin) {
    throw new Error(`${name} must be > ${opts.strictMin} (got ${value})`);
  }
  if (opts?.strictMax !== undefined && value >= opts.strictMax) {
    throw new Error(`${name} must be < ${opts.strictMax} (got ${value})`);
  }
  return value;
}

export function requireStrictInt(
  value: unknown,
  name: string,
  opts?: {minValue?: number; maxValue?: number},
): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new Error(`${name} must be a strict int (got ${String(value)})`);
  }
  if (opts?.minValue !== undefined && value < opts.minValue) {
    throw new Error(`${name} must be >= ${opts.minValue} (got ${value})`);
  }
  if (opts?.maxValue !== undefined && value > opts.maxValue) {
    throw new Error(`${name} must be <= ${opts.maxValue} (got ${value})`);
  }
  return value;
}

export function requireVector(values: readonly number[], length: number, name: string): number[] {
  if (!Array.isArray(values) || values.length !== length) {
    throw new Error(`${name} must have length ${length} (got ${Array.isArray(values) ? values.length : 'non-array'})`);
  }
  const out = new Array<number>(length);
  for (let i = 0; i < length; i++) {
    out[i] = requireFiniteNumber(values[i], `${name}[${i}]`);
  }
  return out;
}

/** Wrap an angle in radians into (-pi, pi]. */
export function wrapAngle(angleRad: number): number {
  const angle = requireFiniteNumber(angleRad, 'angle_rad');
  const wrapped = Math.atan2(Math.sin(angle), Math.cos(angle));
  if (wrapped <= -Math.PI) {
    return Math.PI;
  }
  return wrapped;
}

export function createPlanarMobileManipulator(
  overrides?: Partial<PlanarMobileManipulator>,
): PlanarMobileManipulator {
  const linkLengths = requireVector(
    overrides?.linkLengths ?? [0.45, 0.4, 0.25],
    3,
    'link_lengths',
  ) as unknown as Vec3;
  for (let i = 0; i < 3; i++) {
    requireFiniteNumber(linkLengths[i], `link_lengths[${i}]`, {strictMin: 0.0});
  }
  const mountXy = requireVector(overrides?.mountXy ?? [0.2, 0.0], 2, 'mount_xy') as unknown as Vec2;
  const mountYaw = requireFiniteNumber(overrides?.mountYaw ?? 0.0, 'mount_yaw');
  const qAMin = requireVector(overrides?.qAMin ?? [-2.2, -2.4, -2.2], 3, 'q_a_min') as unknown as Vec3;
  const qAMax = requireVector(overrides?.qAMax ?? [2.2, 2.4, 2.2], 3, 'q_a_max') as unknown as Vec3;
  for (let i = 0; i < 3; i++) {
    if (qAMin[i] >= qAMax[i]) {
      throw new Error(`q_a_min[${i}] (${qAMin[i]}) must be strictly less than q_a_max[${i}] (${qAMax[i]})`);
    }
  }
  const xiMax = requireVector(
    overrides?.xiMax ?? [0.5, 0.5, 1.0, 1.5, 1.8, 2.0],
    6,
    'xi_max',
  ) as unknown as Vec6;
  for (let i = 0; i < 6; i++) {
    requireFiniteNumber(xiMax[i], `xi_max[${i}]`, {strictMin: 0.0});
  }
  return {linkLengths, mountXy, mountYaw, qAMin, qAMax, xiMax};
}

export const DEFAULT_MODEL: PlanarMobileManipulator = createPlanarMobileManipulator();

export function defaultModel(): PlanarMobileManipulator {
  return DEFAULT_MODEL;
}

export function maxArmReachM(model: PlanarMobileManipulator): number {
  return model.linkLengths[0] + model.linkLengths[1] + model.linkLengths[2];
}

export function qAMid(model: PlanarMobileManipulator): Vec3 {
  return [
    0.5 * (model.qAMin[0] + model.qAMax[0]),
    0.5 * (model.qAMin[1] + model.qAMax[1]),
    0.5 * (model.qAMin[2] + model.qAMax[2]),
  ];
}

export function createSimConfig(overrides?: Partial<SimConfig>): SimConfig {
  const cfg: SimConfig = {
    dtS: overrides?.dtS ?? 0.02,
    steps: overrides?.steps ?? 200,
    kpPos: overrides?.kpPos ?? 3.0,
    kpOri: overrides?.kpOri ?? 3.0,
    weights: overrides?.weights ?? [2.0, 2.0, 3.0, 1.0, 1.0, 1.0],
    baseEnabled: overrides?.baseEnabled ?? true,
    useAdaptiveDamping: overrides?.useAdaptiveDamping ?? true,
    fixedDamping: overrides?.fixedDamping ?? 0.02,
    lambdaMax: overrides?.lambdaMax ?? 0.25,
    sigmaThreshold: overrides?.sigmaThreshold ?? 0.08,
    lambdaMin: overrides?.lambdaMin ?? 0.0,
    k0Nullspace: overrides?.k0Nullspace ?? 0.0,
    attenuateNullspaceByDamping: overrides?.attenuateNullspaceByDamping ?? true,
    lambdaRefAttenuation: overrides?.lambdaRefAttenuation ?? 0.1,
    preferredQA: overrides?.preferredQA ?? null,
    charLengthM: overrides?.charLengthM ?? 1.0,
    posTolM: overrides?.posTolM ?? 0.005,
    oriTolRad: overrides?.oriTolRad ?? 0.01,
  };
  requireFiniteNumber(cfg.dtS, 'dt_s', {strictMin: 0.0});
  requireStrictInt(cfg.steps, 'steps', {minValue: 1});
  requireFiniteNumber(cfg.kpPos, 'kp_pos', {minValue: 0.0});
  requireFiniteNumber(cfg.kpOri, 'kp_ori', {minValue: 0.0});
  const w = requireVector(cfg.weights, 6, 'weights');
  for (let i = 0; i < 6; i++) {
    requireFiniteNumber(w[i], `weights[${i}]`, {strictMin: 0.0});
  }
  requireFiniteNumber(cfg.fixedDamping, 'fixed_damping', {minValue: 0.0});
  requireFiniteNumber(cfg.lambdaMax, 'lambda_max', {minValue: 0.0});
  requireFiniteNumber(cfg.sigmaThreshold, 'sigma_threshold', {strictMin: 0.0});
  requireFiniteNumber(cfg.lambdaMin, 'lambda_min', {minValue: 0.0});
  requireFiniteNumber(cfg.k0Nullspace, 'k0_nullspace', {minValue: 0.0});
  requireFiniteNumber(cfg.lambdaRefAttenuation, 'lambda_ref_attenuation', {strictMin: 0.0});
  if (cfg.preferredQA !== null) {
    requireVector(cfg.preferredQA, 3, 'preferred_q_a');
  }
  requireFiniteNumber(cfg.charLengthM, 'char_length_m', {strictMin: 0.0});
  requireFiniteNumber(cfg.posTolM, 'pos_tol_m', {strictMin: 0.0});
  requireFiniteNumber(cfg.oriTolRad, 'ori_tol_rad', {strictMin: 0.0});
  return cfg;
}

export function matValidate(mat: readonly (readonly number[])[], name = 'matrix'): Matrix {
  if (!Array.isArray(mat) || mat.length === 0) {
    throw new Error(`${name} must be a non-empty 2D sequence`);
  }
  let cols: number | null = null;
  const out: Matrix = [];
  for (let r = 0; r < mat.length; r++) {
    const row = mat[r];
    if (!Array.isArray(row) || row.length === 0) {
      throw new Error(`${name}[${r}] must be a non-empty row sequence`);
    }
    if (cols === null) {
      cols = row.length;
    } else if (row.length !== cols) {
      throw new Error(`${name} rows must share equal length (${cols} != ${row.length})`);
    }
    const cleanRow = new Array<number>(row.length);
    for (let c = 0; c < row.length; c++) {
      cleanRow[c] = requireFiniteNumber(row[c], `${name}[${r}][${c}]`);
    }
    out.push(cleanRow);
  }
  return out;
}

export function matTranspose(a: readonly (readonly number[])[]): Matrix {
  const rows = a.length;
  const cols = a[0].length;
  const out: Matrix = new Array(cols);
  for (let c = 0; c < cols; c++) {
    const row = new Array<number>(rows);
    for (let r = 0; r < rows; r++) {
      row[r] = a[r][c];
    }
    out[c] = row;
  }
  return out;
}

export function matMul(a: readonly (readonly number[])[], b: readonly (readonly number[])[]): Matrix {
  const rowsA = a.length;
  const inner = a[0].length;
  if (inner !== b.length) {
    throw new Error(`Matrix dimension mismatch: (${rowsA}, ${inner}) vs (${b.length}, ${b[0].length})`);
  }
  const colsB = b[0].length;
  const out: Matrix = new Array(rowsA);
  for (let r = 0; r < rowsA; r++) {
    const row = new Array<number>(colsB);
    for (let c = 0; c < colsB; c++) {
      let acc = 0.0;
      for (let k = 0; k < inner; k++) {
        acc += a[r][k] * b[k][c];
      }
      row[c] = acc;
    }
    out[r] = row;
  }
  return out;
}

export function matVec(a: readonly (readonly number[])[], v: readonly number[]): number[] {
  const inner = a[0].length;
  const vec = requireVector(v, inner, 'v');
  const out = new Array<number>(a.length);
  for (let r = 0; r < a.length; r++) {
    let acc = 0.0;
    for (let k = 0; k < inner; k++) {
      acc += a[r][k] * vec[k];
    }
    out[r] = acc;
  }
  return out;
}

export function vecNorm(v: readonly number[]): number {
  let sumSq = 0.0;
  for (let i = 0; i < v.length; i++) {
    const x = v[i];
    sumSq += x * x;
  }
  return Math.sqrt(sumSq);
}

export function matFrobeniusNorm(a: readonly (readonly number[])[]): number {
  let sumSq = 0.0;
  for (let r = 0; r < a.length; r++) {
    for (let c = 0; c < a[r].length; c++) {
      const val = a[r][c];
      sumSq += val * val;
    }
  }
  return Math.sqrt(sumSq);
}

export function matMaxAbsDiff(
  a: readonly (readonly number[])[],
  b: readonly (readonly number[])[],
): number {
  if (a.length !== b.length || a[0].length !== b[0].length) {
    throw new Error('Matrix shapes must match for diff');
  }
  let best = 0.0;
  for (let r = 0; r < a.length; r++) {
    for (let c = 0; c < a[0].length; c++) {
      const d = Math.abs(a[r][c] - b[r][c]);
      if (d > best) best = d;
    }
  }
  return best;
}

/** Solve A x = b for 3x3 A using Gaussian elimination with partial pivoting. */
export function solve3x3Gaussian(
  aIn: readonly (readonly number[])[],
  bIn: readonly number[],
): Vec3 {
  const aRaw = matValidate(aIn, 'A');
  if (aRaw.length !== 3 || aRaw[0].length !== 3) {
    throw new Error(`A must be 3x3 (got ${aRaw.length}x${aRaw[0].length})`);
  }
  const b = requireVector(bIn, 3, 'b');
  const a: Matrix = [aRaw[0].slice(), aRaw[1].slice(), aRaw[2].slice()];

  for (let col = 0; col < 3; col++) {
    let pivotRow = col;
    let bestAbs = Math.abs(a[col][col]);
    for (let r = col + 1; r < 3; r++) {
      const cand = Math.abs(a[r][col]);
      if (cand > bestAbs) {
        bestAbs = cand;
        pivotRow = r;
      }
    }
    const pivotVal = a[pivotRow][col];
    if (Math.abs(pivotVal) <= 1e-15 || !Number.isFinite(pivotVal)) {
      throw new Error(`Singular or ill-conditioned 3x3 matrix (pivot=${pivotVal})`);
    }
    if (pivotRow !== col) {
      const tmpRow = a[col];
      a[col] = a[pivotRow];
      a[pivotRow] = tmpRow;
      const tmpB = b[col];
      b[col] = b[pivotRow];
      b[pivotRow] = tmpB;
    }
    const diag = a[col][col];
    for (let r = col + 1; r < 3; r++) {
      const factor = a[r][col] / diag;
      a[r][col] = 0.0;
      for (let c = col + 1; c < 3; c++) {
        a[r][c] -= factor * a[col][c];
      }
      b[r] -= factor * b[col];
    }
  }

  const x = [0.0, 0.0, 0.0];
  for (let r = 2; r >= 0; r--) {
    let sum = 0.0;
    for (let c = r + 1; c < 3; c++) {
      sum += a[r][c] * x[c];
    }
    const rhs = b[r] - sum;
    x[r] = rhs / a[r][r];
    if (!Number.isFinite(x[r])) {
      throw new Error('Non-finite solution in 3x3 Gaussian elimination');
    }
  }
  return [x[0], x[1], x[2]];
}

export function invert3x3(aIn: readonly (readonly number[])[]): Matrix {
  const invCols: Vec3[] = [
    solve3x3Gaussian(aIn, [1.0, 0.0, 0.0]),
    solve3x3Gaussian(aIn, [0.0, 1.0, 0.0]),
    solve3x3Gaussian(aIn, [0.0, 0.0, 1.0]),
  ];
  return [
    [invCols[0][0], invCols[1][0], invCols[2][0]],
    [invCols[0][1], invCols[1][1], invCols[2][1]],
    [invCols[0][2], invCols[1][2], invCols[2][2]],
  ];
}

export function det3x3(aIn: readonly (readonly number[])[]): number {
  const a = matValidate(aIn, 'A');
  if (a.length !== 3 || a[0].length !== 3) {
    throw new Error('A must be 3x3');
  }
  return (
    a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) -
    a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) +
    a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0])
  );
}

/**
 * Cyclic Jacobi eigendecomposition for a real symmetric 3x3 matrix.
 * Returns [eigenvaluesDescending, eigenvectorsColumns].
 */
export function jacobiEigenvalues3x3Sym(
  aIn: readonly (readonly number[])[],
  maxSweeps = 60,
  tol = 1e-14,
): [Vec3, Matrix] {
  requireStrictInt(maxSweeps, 'max_sweeps', {minValue: 1});
  requireFiniteNumber(tol, 'tol', {strictMin: 0.0});
  const raw = matValidate(aIn, 'A');
  if (raw.length !== 3 || raw[0].length !== 3) {
    throw new Error('A must be 3x3');
  }
  const symTol = 1e-8 * Math.max(1.0, matFrobeniusNorm(raw));
  for (let i = 0; i < 3; i++) {
    for (let j = i + 1; j < 3; j++) {
      if (Math.abs(raw[i][j] - raw[j][i]) > symTol) {
        throw new Error(`Matrix is not symmetric at (${i}, ${j}): ${raw[i][j]} vs ${raw[j][i]}`);
      }
    }
  }

  const a: Matrix = [
    [0.5 * (raw[0][0] + raw[0][0]), 0.5 * (raw[0][1] + raw[1][0]), 0.5 * (raw[0][2] + raw[2][0])],
    [0.5 * (raw[1][0] + raw[0][1]), 0.5 * (raw[1][1] + raw[1][1]), 0.5 * (raw[1][2] + raw[2][1])],
    [0.5 * (raw[2][0] + raw[0][2]), 0.5 * (raw[2][1] + raw[1][2]), 0.5 * (raw[2][2] + raw[2][2])],
  ];
  const v: Matrix = [
    [1.0, 0.0, 0.0],
    [0.0, 1.0, 0.0],
    [0.0, 0.0, 1.0],
  ];

  const pairs: readonly (readonly [number, number])[] = [
    [0, 1],
    [0, 2],
    [1, 2],
  ];
  let maxEntry = 1.0;
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const av = Math.abs(a[i][j]);
      if (av > maxEntry) maxEntry = av;
    }
  }
  const eps = tol * maxEntry;

  for (let sweep = 0; sweep < maxSweeps; sweep++) {
    const maxOff = Math.max(Math.abs(a[0][1]), Math.abs(a[0][2]), Math.abs(a[1][2]));
    if (maxOff <= eps) {
      break;
    }
    for (let idx = 0; idx < pairs.length; idx++) {
      const p = pairs[idx][0];
      const q = pairs[idx][1];
      const apq = a[p][q];
      if (Math.abs(apq) <= eps) {
        continue;
      }
      const app = a[p][p];
      const aqq = a[q][q];
      const tau = (aqq - app) / (2.0 * apq);
      const t =
        tau !== 0.0
          ? (tau < 0 ? -1.0 : 1.0) / (Math.abs(tau) + Math.sqrt(1.0 + tau * tau))
          : 1.0;
      const c = 1.0 / Math.sqrt(1.0 + t * t);
      const s = t * c;

      a[p][p] = app - t * apq;
      a[q][q] = aqq + t * apq;
      a[p][q] = 0.0;
      a[q][p] = 0.0;

      for (let r = 0; r < 3; r++) {
        if (r !== p && r !== q) {
          const arp = a[r][p];
          const arq = a[r][q];
          const nrp = c * arp - s * arq;
          const nrq = s * arp + c * arq;
          a[r][p] = nrp;
          a[p][r] = nrp;
          a[r][q] = nrq;
          a[q][r] = nrq;
        }
        const vrp = v[r][p];
        const vrq = v[r][q];
        v[r][p] = c * vrp - s * vrq;
        v[r][q] = s * vrp + c * vrq;
      }
    }
  }

  const order = [0, 1, 2].sort((i, j) => a[j][j] - a[i][i]);
  const eigvals: Vec3 = [a[order[0]][order[0]], a[order[1]][order[1]], a[order[2]][order[2]]];
  const eigvecs: Matrix = [
    [v[0][order[0]], v[0][order[1]], v[0][order[2]]],
    [v[1][order[0]], v[1][order[1]], v[1][order[2]]],
    [v[2][order[0]], v[2][order[1]], v[2][order[2]]],
  ];
  return [eigvals, eigvecs];
}

export function scaleTaskJacobian(
  jMat: readonly (readonly number[])[],
  charLengthM: number | null,
): Matrix {
  const j = matValidate(jMat, 'J');
  if (j.length !== 3) {
    throw new Error(`Task Jacobian must have 3 rows (got ${j.length})`);
  }
  if (charLengthM === null) {
    return [j[0].slice(), j[1].slice(), j[2].slice()];
  }
  const lc = requireFiniteNumber(charLengthM, 'char_length_m', {strictMin: 0.0});
  return [j[0].slice(), j[1].slice(), j[2].map(val => lc * val)];
}

export function singularValues3x3Gram(
  jMat: readonly (readonly number[])[],
  charLengthM: number | null = null,
): Vec3 {
  const j = scaleTaskJacobian(jMat, charLengthM);
  if (j[0].length < 3) {
    throw new Error(`Jacobian must have at least 3 columns (got ${j[0].length})`);
  }
  const gram = matMul(j, matTranspose(j));
  const [eigvals] = jacobiEigenvalues3x3Sym(gram);
  const gramScale = Math.max(1.0, Math.abs(eigvals[0]), Math.abs(eigvals[1]), Math.abs(eigvals[2]));
  const sigmas: [number, number, number] = [0.0, 0.0, 0.0];
  for (let i = 0; i < 3; i++) {
    const ev = eigvals[i];
    if (ev < -1e-9 * gramScale) {
      throw new Error(`Negative Gram eigenvalue detected: ${ev}`);
    }
    sigmas[i] = Math.sqrt(Math.max(0.0, ev));
  }
  return sigmas;
}

export function yoshikawaManipulability(
  jMat: readonly (readonly number[])[],
  charLengthM: number | null = null,
): [number, Vec3] {
  const sigmas = singularValues3x3Gram(jMat, charLengthM);
  return [sigmas[0] * sigmas[1] * sigmas[2], sigmas];
}

export function conditionNumber(sigmas: readonly number[]): number {
  const vals = requireVector(sigmas, 3, 'sigmas');
  const sMax = Math.max(vals[0], vals[1], vals[2]);
  const sMin = Math.min(vals[0], vals[1], vals[2]);
  if (sMin <= 1e-15) {
    return Number.POSITIVE_INFINITY;
  }
  return sMax / sMin;
}

/** 2x2 translational manipulability ellipse from the first two rows of the active Jacobian. */
export function translationalManipulabilityEllipse(
  jMat: readonly (readonly number[])[],
): TranslationalEllipse2D {
  const r0 = jMat[0];
  const r1 = jMat[1];
  let g00 = 0.0;
  let g01 = 0.0;
  let g11 = 0.0;
  for (let k = 0; k < r0.length; k++) {
    g00 += r0[k] * r0[k];
    g01 += r0[k] * r1[k];
    g11 += r1[k] * r1[k];
  }
  const trace = g00 + g11;
  const diff = g00 - g11;
  const disc = Math.sqrt(diff * diff + 4.0 * g01 * g01);
  const lam1 = Math.max(0.0, 0.5 * (trace + disc));
  const lam2 = Math.max(0.0, 0.5 * (trace - disc));
  const angleRad = 0.5 * Math.atan2(2.0 * g01, diff);
  return {
    semiMajor: Math.sqrt(lam1),
    semiMinor: Math.sqrt(lam2),
    angleRad,
  };
}

export function linkPositions(model: PlanarMobileManipulator, q: readonly number[]): LinkPositions2D {
  const qv = requireVector(q, 6, 'q');
  const [xB, yB, thetaB, q1, q2, q3] = qv;
  const [l1, l2, l3] = model.linkLengths;
  const [mx, my] = model.mountXy;
  const cb = Math.cos(thetaB);
  const sb = Math.sin(thetaB);

  const xA = xB + mx * cb - my * sb;
  const yA = yB + mx * sb + my * cb;
  const thetaA = thetaB + model.mountYaw;

  const psi1 = thetaA + q1;
  const psi2 = psi1 + q2;
  const psi3 = psi2 + q3;

  const xJ2 = xA + l1 * Math.cos(psi1);
  const yJ2 = yA + l1 * Math.sin(psi1);
  const xJ3 = xJ2 + l2 * Math.cos(psi2);
  const yJ3 = yJ2 + l2 * Math.sin(psi2);
  const xEe = xJ3 + l3 * Math.cos(psi3);
  const yEe = yJ3 + l3 * Math.sin(psi3);

  return {
    base: [xB, yB],
    armBase: [xA, yA],
    joint2: [xJ2, yJ2],
    joint3: [xJ3, yJ3],
    ee: [xEe, yEe],
  };
}

export function forwardKinematics(model: PlanarMobileManipulator, q: readonly number[]): Vec3 {
  const qv = requireVector(q, 6, 'q');
  const pts = linkPositions(model, qv);
  const phiEe = wrapAngle(qv[2] + model.mountYaw + qv[3] + qv[4] + qv[5]);
  return [pts.ee[0], pts.ee[1], phiEe];
}

export function omniConstraintMatrix(thetaB: number): Matrix {
  const th = requireFiniteNumber(thetaB, 'theta_b');
  const c = Math.cos(th);
  const s = Math.sin(th);
  return [
    [c, -s, 0.0],
    [s, c, 0.0],
    [0.0, 0.0, 1.0],
  ];
}

export function baseGeometricJacobian(q: readonly number[], xEe: readonly number[]): Matrix {
  const qv = requireVector(q, 6, 'q');
  const xv = requireVector(xEe, 3, 'x_ee');
  const dx = xv[0] - qv[0];
  const dy = xv[1] - qv[1];
  return [
    [1.0, 0.0, -dy],
    [0.0, 1.0, dx],
    [0.0, 0.0, 1.0],
  ];
}

export function armLocalJacobian(model: PlanarMobileManipulator, qA: readonly number[]): Matrix {
  const [q1, q2, q3] = requireVector(qA, 3, 'q_a');
  const [l1, l2, l3] = model.linkLengths;
  const a1 = q1;
  const a2 = q1 + q2;
  const a3 = q1 + q2 + q3;

  const s1 = Math.sin(a1);
  const c1 = Math.cos(a1);
  const s2 = Math.sin(a2);
  const c2 = Math.cos(a2);
  const s3 = Math.sin(a3);
  const c3 = Math.cos(a3);

  return [
    [-(l1 * s1 + l2 * s2 + l3 * s3), -(l2 * s2 + l3 * s3), -l3 * s3],
    [l1 * c1 + l2 * c2 + l3 * c3, l2 * c2 + l3 * c3, l3 * c3],
    [1.0, 1.0, 1.0],
  ];
}

export function armWorldJacobian(model: PlanarMobileManipulator, q: readonly number[]): Matrix {
  const qv = requireVector(q, 6, 'q');
  const thetaA = qv[2] + model.mountYaw;
  const c = Math.cos(thetaA);
  const s = Math.sin(thetaA);
  const rot: Matrix = [
    [c, -s, 0.0],
    [s, c, 0.0],
    [0.0, 0.0, 1.0],
  ];
  return matMul(rot, armLocalJacobian(model, [qv[3], qv[4], qv[5]]));
}

export function wholeBodyJacobian(model: PlanarMobileManipulator, q: readonly number[]): Matrix {
  const qv = requireVector(q, 6, 'q');
  const xEe = forwardKinematics(model, qv);
  const jBase = baseGeometricJacobian(qv, xEe);
  const sOmni = omniConstraintMatrix(qv[2]);
  const jB = matMul(jBase, sOmni);
  const jA = armWorldJacobian(model, qv);
  return [
    [...jB[0], ...jA[0]],
    [...jB[1], ...jA[1]],
    [...jB[2], ...jA[2]],
  ];
}

export function wholeBodyJacobianBody(model: PlanarMobileManipulator, q: readonly number[]): Matrix {
  const qv = requireVector(q, 6, 'q');
  const jWorld = wholeBodyJacobian(model, qv);
  const c = Math.cos(qv[2]);
  const s = Math.sin(qv[2]);
  const rotMapToBase: Matrix = [
    [c, s, 0.0],
    [-s, c, 0.0],
    [0.0, 0.0, 1.0],
  ];
  return matMul(rotMapToBase, jWorld);
}

export function taskPoseError(xDes: readonly number[], xCur: readonly number[]): Vec3 {
  const xd = requireVector(xDes, 3, 'x_des');
  const xc = requireVector(xCur, 3, 'x_cur');
  return [xd[0] - xc[0], xd[1] - xc[1], wrapAngle(xd[2] - xc[2])];
}

export function poseErrorNorms(err: readonly number[]): Vec2 {
  const ev = requireVector(err, 3, 'err');
  return [Math.hypot(ev[0], ev[1]), Math.abs(ev[2])];
}

export function dlsSingularGain(sigma: number, damping: number): number {
  const s = requireFiniteNumber(sigma, 'sigma', {minValue: 0.0});
  const lam = requireFiniteNumber(damping, 'damping', {minValue: 0.0});
  const denom = s * s + lam * lam;
  if (denom === 0.0) {
    return Number.POSITIVE_INFINITY;
  }
  return s / denom;
}

export function adaptiveDamping(
  sigmaMin: number,
  lambdaMax = 0.25,
  sigmaThreshold = 0.08,
  lambdaMin = 0.0,
): number {
  const sMin = requireFiniteNumber(sigmaMin, 'sigma_min', {minValue: 0.0});
  const lMax = requireFiniteNumber(lambdaMax, 'lambda_max', {minValue: 0.0});
  const sThr = requireFiniteNumber(sigmaThreshold, 'sigma_threshold', {strictMin: 0.0});
  const lMin = requireFiniteNumber(lambdaMin, 'lambda_min', {minValue: 0.0});
  if (sMin >= sThr) {
    return lMin;
  }
  const ratio = sMin / sThr;
  return Math.sqrt(lMin * lMin + lMax * lMax * (1.0 - ratio * ratio));
}

export function weightedDlsPseudoinverse(
  jMat: readonly (readonly number[])[],
  weights: readonly number[],
  damping: number,
): Matrix {
  const j = matValidate(jMat, 'J');
  if (j.length !== 3) {
    throw new Error(`J must have 3 rows (got ${j.length})`);
  }
  const n = j[0].length;
  const wDiag = requireVector(weights, n, 'weights');
  for (let i = 0; i < n; i++) {
    requireFiniteNumber(wDiag[i], `weights[${i}]`, {strictMin: 0.0});
  }
  const lam = requireFiniteNumber(damping, 'damping', {minValue: 0.0});

  const wInvJt: Matrix = new Array(n);
  for (let c = 0; c < n; c++) {
    wInvJt[c] = [j[0][c] / wDiag[c], j[1][c] / wDiag[c], j[2][c] / wDiag[c]];
  }
  const gramW = matMul(j, wInvJt);
  const lam2 = lam * lam;
  gramW[0][0] += lam2;
  gramW[1][1] += lam2;
  gramW[2][2] += lam2;
  const gramInv = invert3x3(gramW);
  return matMul(wInvJt, gramInv);
}

export function nullspaceProjector(
  jPinv: readonly (readonly number[])[],
  jMat: readonly (readonly number[])[],
): Matrix {
  const jp = matValidate(jPinv, 'J_pinv');
  const j = matValidate(jMat, 'J');
  const n = jp.length;
  if (jp[0].length !== j.length || j[0].length !== n) {
    throw new Error('Incompatible shapes for nullspace projector');
  }
  const prod = matMul(jp, j);
  const out: Matrix = new Array(n);
  for (let r = 0; r < n; r++) {
    const row = new Array<number>(n);
    for (let c = 0; c < n; c++) {
      row[c] = (r === c ? 1.0 : 0.0) - prod[r][c];
    }
    out[r] = row;
  }
  return out;
}

/** Closed-form task leakage identity: lambda^2 (J W^{-1} J^T + lambda^2 I_3)^{-1} J xi_0. */
export function closedFormNullspaceLeakage(
  jMat: readonly (readonly number[])[],
  weights: readonly number[],
  damping: number,
  xi0: readonly number[],
): Vec3 {
  const j = matValidate(jMat, 'J');
  const n = j[0].length;
  const wDiag = requireVector(weights, n, 'weights');
  const lam = requireFiniteNumber(damping, 'damping', {minValue: 0.0});
  const x0 = requireVector(xi0, n, 'xi_0');

  const wInvJt: Matrix = new Array(n);
  for (let c = 0; c < n; c++) {
    wInvJt[c] = [j[0][c] / wDiag[c], j[1][c] / wDiag[c], j[2][c] / wDiag[c]];
  }
  const gramW = matMul(j, wInvJt);
  const lam2 = lam * lam;
  gramW[0][0] += lam2;
  gramW[1][1] += lam2;
  gramW[2][2] += lam2;
  const rhs = matVec(j, x0);
  const rhsScaled: Vec3 = [lam2 * rhs[0], lam2 * rhs[1], lam2 * rhs[2]];
  const leak = matVec(invert3x3(gramW), rhsScaled);
  return [leak[0], leak[1], leak[2]];
}

export function wholeBodyIkStepVelocity(
  jMat: readonly (readonly number[])[],
  xDotDes: readonly number[],
  weights: readonly number[],
  damping: number,
  xi0: readonly number[],
): IKVelocityResult {
  const j = matValidate(jMat, 'J');
  const n = j[0].length;
  const xd = requireVector(xDotDes, 3, 'x_dot_des');
  const x0 = requireVector(xi0, n, 'xi_0');

  const jPinv = weightedDlsPseudoinverse(j, weights, damping);
  const proj = nullspaceProjector(jPinv, j);
  const xiPrimary = matVec(jPinv, xd);
  const xiNull = matVec(proj, x0);
  const xiTotal = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    xiTotal[i] = xiPrimary[i] + xiNull[i];
  }

  const jPrim = matVec(j, xiPrimary);
  const jNull = matVec(j, xiNull);
  const jTot = matVec(j, xiTotal);
  const primaryResidual: Vec3 = [jPrim[0] - xd[0], jPrim[1] - xd[1], jPrim[2] - xd[2]];
  const totalResidual: Vec3 = [jTot[0] - xd[0], jTot[1] - xd[1], jTot[2] - xd[2]];

  return {
    xiPrimary,
    xiNull,
    xiTotal,
    jPinv,
    primaryResidual,
    nullspaceLeakage: [jNull[0], jNull[1], jNull[2]],
    totalResidual,
  };
}

export function jointLimitCenteringPotential(
  model: PlanarMobileManipulator,
  qA: readonly number[],
  preferredQA: Vec3 | null = null,
): number {
  const qa = requireVector(qA, 3, 'q_a');
  const qPref = preferredQA === null ? qAMid(model) : requireVector(preferredQA, 3, 'preferred_q_a');
  let total = 0.0;
  for (let i = 0; i < 3; i++) {
    const span = model.qAMax[i] - model.qAMin[i];
    const normDev = (qa[i] - qPref[i]) / span;
    total += normDev * normDev;
  }
  return -total / 6.0;
}

export function jointLimitCenteringGradient(
  model: PlanarMobileManipulator,
  qA: readonly number[],
  preferredQA: Vec3 | null = null,
): Vec3 {
  const qa = requireVector(qA, 3, 'q_a');
  const qPref = preferredQA === null ? qAMid(model) : requireVector(preferredQA, 3, 'preferred_q_a');
  const grads: [number, number, number] = [0.0, 0.0, 0.0];
  for (let i = 0; i < 3; i++) {
    const span = model.qAMax[i] - model.qAMin[i];
    grads[i] = -(qa[i] - qPref[i]) / (3.0 * span * span);
  }
  return grads;
}

export function jointLimitMargins(model: PlanarMobileManipulator, qA: readonly number[]): Vec3 {
  const qa = requireVector(qA, 3, 'q_a');
  const out: [number, number, number] = [0.0, 0.0, 0.0];
  for (let i = 0; i < 3; i++) {
    const span = model.qAMax[i] - model.qAMin[i];
    const dist = Math.min(qa[i] - model.qAMin[i], model.qAMax[i] - qa[i]);
    out[i] = dist / span;
  }
  return out;
}

export function jointLimitMarginMin(model: PlanarMobileManipulator, qA: readonly number[]): number {
  const margins = jointLimitMargins(model, qA);
  return Math.min(margins[0], margins[1], margins[2]);
}

export function dampingAttenuationFactor(damping: number, lambdaRef = 0.1): number {
  const lam = requireFiniteNumber(damping, 'damping', {minValue: 0.0});
  const lRef = requireFiniteNumber(lambdaRef, 'lambda_ref', {strictMin: 0.0});
  const ratio = lam / lRef;
  return 1.0 / (1.0 + ratio * ratio);
}

export function buildSecondaryVelocity(
  k0: number,
  gradQA: readonly number[],
  damping: number,
  attenuateByDamping = true,
  lambdaRef = 0.1,
  baseXi0: Vec3 = [0.0, 0.0, 0.0],
): Vec6 {
  const gain = requireFiniteNumber(k0, 'k0', {minValue: 0.0});
  const gArm = requireVector(gradQA, 3, 'grad_q_a');
  const gBase = requireVector(baseXi0, 3, 'base_xi_0');
  const scale = attenuateByDamping ? dampingAttenuationFactor(damping, lambdaRef) : 1.0;
  const eff = gain * scale;
  return [
    eff * gBase[0],
    eff * gBase[1],
    eff * gBase[2],
    eff * gArm[0],
    eff * gArm[1],
    eff * gArm[2],
  ];
}

export function scaleVelocityUniform(
  xi: readonly number[],
  xiMax: readonly number[],
): [number[], boolean, number] {
  if (xi.length !== xiMax.length) {
    throw new Error(`xi length (${xi.length}) must match xi_max length (${xiMax.length})`);
  }
  const v = requireVector(xi, xi.length, 'xi');
  const limits = requireVector(xiMax, xiMax.length, 'xi_max');
  let ratio = 0.0;
  for (let i = 0; i < v.length; i++) {
    requireFiniteNumber(limits[i], `xi_max[${i}]`, {strictMin: 0.0});
    const r = Math.abs(v[i]) / limits[i];
    if (r > ratio) ratio = r;
  }
  if (ratio > 1.0) {
    return [v.map(val => val / ratio), true, ratio];
  }
  return [v, false, ratio];
}

/** Deterministic closed-loop resolved-rate IK rollout (1:1 mirror of simulator.simulate_ik_rollout). */
export function simulateIkRollout(
  model: PlanarMobileManipulator,
  qInit: readonly number[],
  xDes: readonly number[],
  cfg: SimConfig,
  experiment: string,
  variant: string,
): RolloutResult {
  const qList = requireVector(qInit, 6, 'q_init');
  const xdArr = requireVector(xDes, 3, 'x_des');
  const xd: Vec3 = [xdArr[0], xdArr[1], xdArr[2]];
  const qInitial: Vec6 = [qList[0], qList[1], qList[2], qList[3], qList[4], qList[5]];

  for (let i = 0; i < 3; i++) {
    if (qList[3 + i] < model.qAMin[i] || qList[3 + i] > model.qAMax[i]) {
      throw new Error(
        `q_init[${3 + i}]=${qList[3 + i]} outside arm limits [${model.qAMin[i]}, ${model.qAMax[i]}]`,
      );
    }
  }

  const inspect = (
    qCur: readonly number[],
  ): {xCur: Vec3; jActive: Matrix; wRaw: number; wScaled: number; sigRaw: Vec3} => {
    const xCur = forwardKinematics(model, qCur);
    const jActive = cfg.baseEnabled ? wholeBodyJacobian(model, qCur) : armWorldJacobian(model, qCur);
    const [wRaw, sigRaw] = yoshikawaManipulability(jActive, null);
    const [wScaled] = yoshikawaManipulability(jActive, cfg.charLengthM);
    return {xCur, jActive, wRaw, wScaled, sigRaw};
  };

  const initInsp = inspect(qList);
  const [pos0, ori0] = poseErrorNorms(taskPoseError(xd, initInsp.xCur));
  const h0 = jointLimitCenteringPotential(model, [qList[3], qList[4], qList[5]], cfg.preferredQA);
  const m0 = jointLimitMarginMin(model, [qList[3], qList[4], qList[5]]);

  const trace: TraceRecord[] = [];
  let convergeStep: number | null = null;
  let minWRaw = initInsp.wRaw;
  let minSigmaRaw = initInsp.sigRaw[2];
  let maxRawSatRatio = 0.0;
  let peakRawXiNorm = 0.0;
  let peakCmdXiNorm = 0.0;
  let peakGainRatio = 0.0;
  let maxLeak = 0.0;
  let satSteps = 0;
  let baseTravelM = 0.0;
  let maxDamping = 0.0;
  let lastDamping = 0.0;

  for (let step = 0; step < cfg.steps; step++) {
    const qCur: Vec6 = [qList[0], qList[1], qList[2], qList[3], qList[4], qList[5]];
    const {xCur, jActive, wRaw, wScaled, sigRaw} = inspect(qCur);
    const err = taskPoseError(xd, xCur);
    const [posErr, oriErr] = poseErrorNorms(err);
    const xDotDes: Vec3 = [cfg.kpPos * err[0], cfg.kpPos * err[1], cfg.kpOri * err[2]];

    const lam = cfg.useAdaptiveDamping
      ? adaptiveDamping(sigRaw[2], cfg.lambdaMax, cfg.sigmaThreshold, cfg.lambdaMin)
      : cfg.fixedDamping;
    lastDamping = lam;
    if (lam > maxDamping) maxDamping = lam;

    const qArmCur: Vec3 = [qCur[3], qCur[4], qCur[5]];
    const gradQA = jointLimitCenteringGradient(model, qArmCur, cfg.preferredQA);
    const xi0Full = buildSecondaryVelocity(
      cfg.k0Nullspace,
      gradQA,
      lam,
      cfg.attenuateNullspaceByDamping,
      cfg.lambdaRefAttenuation,
    );

    const activeWeights = cfg.baseEnabled ? cfg.weights : cfg.weights.slice(3, 6);
    const activeXi0 = cfg.baseEnabled ? xi0Full : xi0Full.slice(3, 6);
    const activeLimits = cfg.baseEnabled ? model.xiMax : model.xiMax.slice(3, 6);

    const velRes = wholeBodyIkStepVelocity(jActive, xDotDes, activeWeights, lam, activeXi0);
    const leakNorm = vecNorm(velRes.nullspaceLeakage);
    if (leakNorm > maxLeak) maxLeak = leakNorm;

    const rawPrimNorm = vecNorm(velRes.xiPrimary);
    const xdNorm = vecNorm(xDotDes);
    if (xdNorm > 1e-12) {
      const gainRatio = rawPrimNorm / xdNorm;
      if (gainRatio > peakGainRatio) peakGainRatio = gainRatio;
    }
    const rawXiNorm = vecNorm(velRes.xiTotal);
    if (rawXiNorm > peakRawXiNorm) peakRawXiNorm = rawXiNorm;

    const [xiScaledActive, saturated, satRatio] = scaleVelocityUniform(
      velRes.xiTotal,
      activeLimits,
    );
    if (satRatio > maxRawSatRatio) maxRawSatRatio = satRatio;
    if (saturated) satSteps += 1;
    const cmdXiNorm = vecNorm(xiScaledActive);
    if (cmdXiNorm > peakCmdXiNorm) peakCmdXiNorm = cmdXiNorm;

    const xiCmd: Vec6 = cfg.baseEnabled
      ? [
          xiScaledActive[0],
          xiScaledActive[1],
          xiScaledActive[2],
          xiScaledActive[3],
          xiScaledActive[4],
          xiScaledActive[5],
        ]
      : [0.0, 0.0, 0.0, xiScaledActive[0], xiScaledActive[1], xiScaledActive[2]];

    const hCur = jointLimitCenteringPotential(model, qArmCur, cfg.preferredQA);
    const mCur = jointLimitMarginMin(model, qArmCur);
    if (wRaw < minWRaw) minWRaw = wRaw;
    if (sigRaw[2] < minSigmaRaw) minSigmaRaw = sigRaw[2];

    trace.push({
      experiment,
      variant,
      step,
      tS: step * cfg.dtS,
      q: qCur,
      xEe: xCur,
      xDes: xd,
      posErrM: posErr,
      oriErrRad: oriErr,
      xiCmd,
      rawSatRatio: satRatio,
      saturated,
      damping: lam,
      wRaw,
      wScaled,
      sigmaMinRaw: sigRaw[2],
      condRaw: conditionNumber(sigRaw),
      nullspaceLeakNorm: leakNorm,
      hLimit: hCur,
      limitMarginMin: mCur,
    });

    if (convergeStep === null && posErr <= cfg.posTolM && oriErr <= cfg.oriTolRad) {
      convergeStep = step;
    }

    const sOmni = omniConstraintMatrix(qList[2]);
    const dxB = (sOmni[0][0] * xiCmd[0] + sOmni[0][1] * xiCmd[1]) * cfg.dtS;
    const dyB = (sOmni[1][0] * xiCmd[0] + sOmni[1][1] * xiCmd[1]) * cfg.dtS;
    const dthB = xiCmd[2] * cfg.dtS;
    qList[0] = requireFiniteNumber(qList[0] + dxB, 'q_next[0]');
    qList[1] = requireFiniteNumber(qList[1] + dyB, 'q_next[1]');
    qList[2] = wrapAngle(qList[2] + dthB);
    baseTravelM += Math.hypot(dxB, dyB);

    for (let i = 0; i < 3; i++) {
      const nextQA = requireFiniteNumber(qList[3 + i] + xiCmd[3 + i] * cfg.dtS, `q_next[${3 + i}]`);
      qList[3 + i] = Math.max(model.qAMin[i], Math.min(model.qAMax[i], nextQA));
    }
  }

  const qFinal: Vec6 = [qList[0], qList[1], qList[2], qList[3], qList[4], qList[5]];
  const finInsp = inspect(qFinal);
  const [posFin, oriFin] = poseErrorNorms(taskPoseError(xd, finInsp.xCur));
  const hFin = jointLimitCenteringPotential(model, [qFinal[3], qFinal[4], qFinal[5]], cfg.preferredQA);
  const mFin = jointLimitMarginMin(model, [qFinal[3], qFinal[4], qFinal[5]]);
  const converged = posFin <= cfg.posTolM && oriFin <= cfg.oriTolRad;

  return {
    experiment,
    variant,
    baseEnabled: cfg.baseEnabled,
    converged,
    convergeStep,
    initialQ: qInitial,
    finalQ: qFinal,
    initialPosErrM: pos0,
    finalPosErrM: posFin,
    initialOriErrRad: ori0,
    finalOriErrRad: oriFin,
    initialWRaw: initInsp.wRaw,
    finalWRaw: finInsp.wRaw,
    minWRaw,
    finalWScaled: finInsp.wScaled,
    initialSigmaMinRaw: initInsp.sigRaw[2],
    finalSigmaMinRaw: finInsp.sigRaw[2],
    minSigmaMinRaw: minSigmaRaw,
    initialHLimit: h0,
    finalHLimit: hFin,
    initialLimitMarginMin: m0,
    finalLimitMarginMin: mFin,
    maxRawSatRatio,
    peakRawXiNorm,
    peakCmdXiNorm,
    peakGainRatio,
    maxNullspaceLeakNorm: maxLeak,
    saturationSteps: satSteps,
    totalSteps: cfg.steps,
    baseTravelM,
    finalDamping: lastDamping,
    maxDamping,
    trace,
  };
}

/**
 * Interactive UI wrapper: runs exact `simulateIkRollout`, and if an undamped fixed-base
 * interactive tweak hits an exact numerical singularity (`pivot <= 1e-15`), falls back
 * gracefully with a partial/diagnostic rollout instead of throwing in React render.
 */
export function simulateIkRolloutSafe(
  model: PlanarMobileManipulator,
  qInit: Vec6,
  xDes: Vec3,
  cfg: SimConfig,
  experiment: string,
  variant: string,
): SafeRolloutOutcome {
  try {
    const result = simulateIkRollout(model, qInit, xDes, cfg, experiment, variant);
    return {result, singularAborted: false, singularError: null};
  } catch (err) {
    // Re-run with tiny numerical floor damping only as fallback diagnostics? No — keep honest
    // exact failure: produce a 1-step safe-stop diagnostic rollout at qInit so user sees exact stop.
    const xCur = forwardKinematics(model, qInit);
    const jActive = cfg.baseEnabled ? wholeBodyJacobian(model, qInit) : armWorldJacobian(model, qInit);
    const [wRaw, sigRaw] = yoshikawaManipulability(jActive, null);
    const [wScaled] = yoshikawaManipulability(jActive, cfg.charLengthM);
    const [posErr, oriErr] = poseErrorNorms(taskPoseError(xDes, xCur));
    const h0 = jointLimitCenteringPotential(model, [qInit[3], qInit[4], qInit[5]], cfg.preferredQA);
    const m0 = jointLimitMarginMin(model, [qInit[3], qInit[4], qInit[5]]);
    const rec: TraceRecord = {
      experiment,
      variant,
      step: 0,
      tS: 0.0,
      q: qInit,
      xEe: xCur,
      xDes,
      posErrM: posErr,
      oriErrRad: oriErr,
      xiCmd: [0, 0, 0, 0, 0, 0],
      rawSatRatio: 0,
      saturated: false,
      damping: cfg.useAdaptiveDamping
        ? adaptiveDamping(sigRaw[2], cfg.lambdaMax, cfg.sigmaThreshold, cfg.lambdaMin)
        : cfg.fixedDamping,
      wRaw,
      wScaled,
      sigmaMinRaw: sigRaw[2],
      condRaw: conditionNumber(sigRaw),
      nullspaceLeakNorm: 0,
      hLimit: h0,
      limitMarginMin: m0,
    };
    const result: RolloutResult = {
      experiment,
      variant,
      baseEnabled: cfg.baseEnabled,
      converged: false,
      convergeStep: null,
      initialQ: qInit,
      finalQ: qInit,
      initialPosErrM: posErr,
      finalPosErrM: posErr,
      initialOriErrRad: oriErr,
      finalOriErrRad: oriErr,
      initialWRaw: wRaw,
      finalWRaw: wRaw,
      minWRaw: wRaw,
      finalWScaled: wScaled,
      initialSigmaMinRaw: sigRaw[2],
      finalSigmaMinRaw: sigRaw[2],
      minSigmaMinRaw: sigRaw[2],
      initialHLimit: h0,
      finalHLimit: h0,
      initialLimitMarginMin: m0,
      finalLimitMarginMin: m0,
      maxRawSatRatio: 0,
      peakRawXiNorm: 0,
      peakCmdXiNorm: 0,
      peakGainRatio: 0,
      maxNullspaceLeakNorm: 0,
      saturationSteps: 0,
      totalSteps: 1,
      baseTravelM: 0,
      finalDamping: rec.damping,
      maxDamping: rec.damping,
      trace: [rec],
    };
    return {
      result,
      singularAborted: true,
      singularError: err instanceof Error ? err.message : String(err),
    };
  }
}

// =============================================================================
// Four standard comparative experiments (1:1 mirror of simulator.py)
// =============================================================================

export interface FixedBaseFailResult {
  readonly maxArmReachM: number;
  readonly targetDistFromArmMountM: number;
  readonly targetPose: Vec3;
  readonly rollout: RolloutResult;
}

export function runFixedBaseFail(model: PlanarMobileManipulator = DEFAULT_MODEL): FixedBaseFailResult {
  const q0: Vec6 = [0.0, 0.0, 0.0, 0.35, -0.7, 0.35];
  const xDes: Vec3 = [1.95, 0.35, 0.2];
  const cfg = createSimConfig({
    dtS: 0.02,
    steps: 220,
    kpPos: 3.0,
    kpOri: 3.0,
    baseEnabled: false,
    useAdaptiveDamping: true,
    lambdaMax: 0.2,
    sigmaThreshold: 0.08,
    k0Nullspace: 0.0,
  });
  const rollout = simulateIkRollout(model, q0, xDes, cfg, 'fixed_base_fail', 'fixed_base');
  const mountDist = Math.hypot(xDes[0] - model.mountXy[0], xDes[1] - model.mountXy[1]);
  return {
    maxArmReachM: maxArmReachM(model),
    targetDistFromArmMountM: mountDist,
    targetPose: xDes,
    rollout,
  };
}

export interface CoordinatedReachResult {
  readonly maxArmReachM: number;
  readonly targetPose: Vec3;
  readonly rollout: RolloutResult;
}

export function runCoordinatedReach(
  model: PlanarMobileManipulator = DEFAULT_MODEL,
): CoordinatedReachResult {
  const q0: Vec6 = [0.0, 0.0, 0.0, 0.35, -0.7, 0.35];
  const xDes: Vec3 = [1.95, 0.35, 0.2];
  const cfg = createSimConfig({
    dtS: 0.02,
    steps: 220,
    kpPos: 3.0,
    kpOri: 3.0,
    weights: [1.5, 1.5, 2.5, 1.0, 1.0, 1.0],
    baseEnabled: true,
    useAdaptiveDamping: true,
    lambdaMax: 0.2,
    sigmaThreshold: 0.08,
    k0Nullspace: 1.2,
    preferredQA: [0.0, -0.9, 0.9],
  });
  const rollout = simulateIkRollout(model, q0, xDes, cfg, 'coordinated_reach', 'whole_body_6dof');
  return {
    maxArmReachM: maxArmReachM(model),
    targetPose: xDes,
    rollout,
  };
}

export interface JointLimitNullspaceResult {
  readonly initialQ: Vec6;
  readonly heldTargetPose: Vec3;
  readonly oneStepOrthogonality: {
    readonly lambda0LeakNorm: number;
    readonly damped015LeakNorm: number;
    readonly damped015AttenuatedLeakNorm: number;
  };
  readonly variants: Readonly<Record<NullspaceVariant, RolloutResult>>;
}

export function runJointLimitNullspace(
  model: PlanarMobileManipulator = DEFAULT_MODEL,
): JointLimitNullspaceResult {
  const q0: Vec6 = [0.0, 0.0, 0.0, 1.85, 1.95, -1.75];
  const xDes = forwardKinematics(model, q0);
  const common = {
    dtS: 0.02,
    steps: 180,
    kpPos: 4.0,
    kpOri: 4.0,
    weights: [1.0, 1.0, 1.5, 1.0, 1.0, 1.0] as Vec6,
    baseEnabled: true,
    useAdaptiveDamping: false,
  };
  const noNullspace = simulateIkRollout(
    model,
    q0,
    xDes,
    createSimConfig({
      ...common,
      fixedDamping: 0.0,
      k0Nullspace: 0.0,
      attenuateNullspaceByDamping: false,
    }),
    'joint_limit_nullspace',
    'no_nullspace',
  );
  const exactLambda0 = simulateIkRollout(
    model,
    q0,
    xDes,
    createSimConfig({
      ...common,
      fixedDamping: 0.0,
      k0Nullspace: 4.0,
      attenuateNullspaceByDamping: false,
    }),
    'joint_limit_nullspace',
    'nullspace_exact_lambda0',
  );
  const damped015 = simulateIkRollout(
    model,
    q0,
    xDes,
    createSimConfig({
      ...common,
      fixedDamping: 0.15,
      k0Nullspace: 4.0,
      attenuateNullspaceByDamping: false,
    }),
    'joint_limit_nullspace',
    'nullspace_damped_015',
  );

  const j0 = wholeBodyJacobian(model, q0);
  const grad0 = jointLimitCenteringGradient(model, [q0[3], q0[4], q0[5]]);
  const xi0 = buildSecondaryVelocity(4.0, grad0, 0.0, false);
  const w0: Vec6 = [1.0, 1.0, 1.5, 1.0, 1.0, 1.0];
  const stepExact = wholeBodyIkStepVelocity(j0, [0.0, 0.0, 0.0], w0, 0.0, xi0);
  const stepDamped = wholeBodyIkStepVelocity(j0, [0.0, 0.0, 0.0], w0, 0.15, xi0);
  const stepDampedAtten = wholeBodyIkStepVelocity(
    j0,
    [0.0, 0.0, 0.0],
    w0,
    0.15,
    buildSecondaryVelocity(4.0, grad0, 0.15, true, 0.1),
  );

  return {
    initialQ: q0,
    heldTargetPose: xDes,
    oneStepOrthogonality: {
      lambda0LeakNorm: vecNorm(stepExact.nullspaceLeakage),
      damped015LeakNorm: vecNorm(stepDamped.nullspaceLeakage),
      damped015AttenuatedLeakNorm: vecNorm(stepDampedAtten.nullspaceLeakage),
    },
    variants: {
      no_nullspace: noNullspace,
      nullspace_exact_lambda0: exactLambda0,
      nullspace_damped_015: damped015,
    },
  };
}

export interface SingularityDampingResult {
  readonly initialQ: Vec6;
  readonly targetPose: Vec3;
  readonly exactCollinearCheck: {
    readonly sigmaValues: Vec3;
    readonly wRaw: number;
  };
  readonly theoreticalGainBounds: {
    readonly tinyDamping1e4MaxGain: number;
    readonly fixedDamping010MaxGain: number;
    readonly peakAtSigmaEqLambda010: number;
  };
  readonly variants: Readonly<Record<SingularityVariant, RolloutResult>>;
}

export function runSingularityDamping(
  model: PlanarMobileManipulator = DEFAULT_MODEL,
): SingularityDampingResult {
  const q0: Vec6 = [0.0, 0.0, 0.0, 0.0, 0.005, -0.005];
  const x0 = forwardKinematics(model, q0);
  const xDes: Vec3 = [x0[0] - 0.18, x0[1] + 0.08, x0[2] + 0.25];

  const tiny = simulateIkRollout(
    model,
    q0,
    xDes,
    createSimConfig({
      dtS: 0.02,
      steps: 120,
      kpPos: 3.0,
      kpOri: 3.0,
      baseEnabled: false,
      useAdaptiveDamping: false,
      fixedDamping: 1e-4,
    }),
    'singularity_damping',
    'tiny_damping_1e4',
  );
  const fixed010 = simulateIkRollout(
    model,
    q0,
    xDes,
    createSimConfig({
      dtS: 0.02,
      steps: 120,
      kpPos: 3.0,
      kpOri: 3.0,
      baseEnabled: false,
      useAdaptiveDamping: false,
      fixedDamping: 0.1,
    }),
    'singularity_damping',
    'fixed_damping_010',
  );
  const adaptive = simulateIkRollout(
    model,
    q0,
    xDes,
    createSimConfig({
      dtS: 0.02,
      steps: 120,
      kpPos: 3.0,
      kpOri: 3.0,
      baseEnabled: false,
      useAdaptiveDamping: true,
      lambdaMax: 0.25,
      sigmaThreshold: 0.08,
      lambdaMin: 0.0,
    }),
    'singularity_damping',
    'adaptive_damping',
  );

  const qCollinear: Vec6 = [0.0, 0.0, 0.0, 0.0, 0.0, 0.0];
  const jCollinear = armWorldJacobian(model, qCollinear);
  const [wCol, sigCol] = yoshikawaManipulability(jCollinear, null);

  return {
    initialQ: q0,
    targetPose: xDes,
    exactCollinearCheck: {
      sigmaValues: sigCol,
      wRaw: wCol,
    },
    theoreticalGainBounds: {
      tinyDamping1e4MaxGain: 1.0 / (2.0 * 1e-4),
      fixedDamping010MaxGain: 1.0 / (2.0 * 0.1),
      peakAtSigmaEqLambda010: dlsSingularGain(0.1, 0.1),
    },
    variants: {
      tiny_damping_1e4: tiny,
      fixed_damping_010: fixed010,
      adaptive_damping: adaptive,
    },
  };
}

export interface AllReferencePresets {
  readonly fixedBaseFail: FixedBaseFailResult;
  readonly coordinatedReach: CoordinatedReachResult;
  readonly jointLimitNullspace: JointLimitNullspaceResult;
  readonly singularityDamping: SingularityDampingResult;
  readonly rows: readonly {
    readonly id: string;
    readonly experiment: ExperimentName;
    readonly variant: VariantName;
    readonly rollout: RolloutResult;
  }[];
}

export function runAllReferencePresets(
  model: PlanarMobileManipulator = DEFAULT_MODEL,
): AllReferencePresets {
  const fixedBaseFail = runFixedBaseFail(model);
  const coordinatedReach = runCoordinatedReach(model);
  const jointLimitNullspace = runJointLimitNullspace(model);
  const singularityDamping = runSingularityDamping(model);

  return {
    fixedBaseFail,
    coordinatedReach,
    jointLimitNullspace,
    singularityDamping,
    rows: [
      {
        id: 'fixed_base_fail:fixed_base',
        experiment: 'fixed_base_fail',
        variant: 'fixed_base',
        rollout: fixedBaseFail.rollout,
      },
      {
        id: 'coordinated_reach:whole_body_6dof',
        experiment: 'coordinated_reach',
        variant: 'whole_body_6dof',
        rollout: coordinatedReach.rollout,
      },
      {
        id: 'joint_limit_nullspace:no_nullspace',
        experiment: 'joint_limit_nullspace',
        variant: 'no_nullspace',
        rollout: jointLimitNullspace.variants.no_nullspace,
      },
      {
        id: 'joint_limit_nullspace:nullspace_exact_lambda0',
        experiment: 'joint_limit_nullspace',
        variant: 'nullspace_exact_lambda0',
        rollout: jointLimitNullspace.variants.nullspace_exact_lambda0,
      },
      {
        id: 'joint_limit_nullspace:nullspace_damped_015',
        experiment: 'joint_limit_nullspace',
        variant: 'nullspace_damped_015',
        rollout: jointLimitNullspace.variants.nullspace_damped_015,
      },
      {
        id: 'singularity_damping:tiny_damping_1e4',
        experiment: 'singularity_damping',
        variant: 'tiny_damping_1e4',
        rollout: singularityDamping.variants.tiny_damping_1e4,
      },
      {
        id: 'singularity_damping:fixed_damping_010',
        experiment: 'singularity_damping',
        variant: 'fixed_damping_010',
        rollout: singularityDamping.variants.fixed_damping_010,
      },
      {
        id: 'singularity_damping:adaptive_damping',
        experiment: 'singularity_damping',
        variant: 'adaptive_damping',
        rollout: singularityDamping.variants.adaptive_damping,
      },
    ],
  };
}

/** Build exact PlaygroundParams corresponding to a preset + optional sub-variant. */
export function createPresetParams(
  experiment: ExperimentName,
  subVariant?: VariantName,
  model: PlanarMobileManipulator = DEFAULT_MODEL,
): PlaygroundParams {
  switch (experiment) {
    case 'fixed_base_fail':
      return {
        experiment: 'fixed_base_fail',
        variant: 'fixed_base',
        qInit: [0.0, 0.0, 0.0, 0.35, -0.7, 0.35],
        xDes: [1.95, 0.35, 0.2],
        dtS: 0.02,
        steps: 220,
        kpPos: 3.0,
        kpOri: 3.0,
        weights: [2.0, 2.0, 3.0, 1.0, 1.0, 1.0],
        baseEnabled: false,
        useAdaptiveDamping: true,
        fixedDamping: 0.02,
        lambdaMax: 0.2,
        sigmaThreshold: 0.08,
        lambdaMin: 0.0,
        k0Nullspace: 0.0,
        attenuateNullspaceByDamping: true,
        lambdaRefAttenuation: 0.1,
        preferredQA: null,
      };

    case 'coordinated_reach':
      return {
        experiment: 'coordinated_reach',
        variant: 'whole_body_6dof',
        qInit: [0.0, 0.0, 0.0, 0.35, -0.7, 0.35],
        xDes: [1.95, 0.35, 0.2],
        dtS: 0.02,
        steps: 220,
        kpPos: 3.0,
        kpOri: 3.0,
        weights: [1.5, 1.5, 2.5, 1.0, 1.0, 1.0],
        baseEnabled: true,
        useAdaptiveDamping: true,
        fixedDamping: 0.02,
        lambdaMax: 0.2,
        sigmaThreshold: 0.08,
        lambdaMin: 0.0,
        k0Nullspace: 1.2,
        attenuateNullspaceByDamping: true,
        lambdaRefAttenuation: 0.1,
        preferredQA: [0.0, -0.9, 0.9],
      };

    case 'joint_limit_nullspace': {
      const q0: Vec6 = [0.0, 0.0, 0.0, 1.85, 1.95, -1.75];
      const xDes = forwardKinematics(model, q0);
      const v: NullspaceVariant =
        subVariant === 'no_nullspace' || subVariant === 'nullspace_damped_015'
          ? subVariant
          : 'nullspace_exact_lambda0';
      return {
        experiment: 'joint_limit_nullspace',
        variant: v,
        qInit: q0,
        xDes,
        dtS: 0.02,
        steps: 180,
        kpPos: 4.0,
        kpOri: 4.0,
        weights: [1.0, 1.0, 1.5, 1.0, 1.0, 1.0],
        baseEnabled: true,
        useAdaptiveDamping: false,
        fixedDamping: v === 'nullspace_damped_015' ? 0.15 : 0.0,
        lambdaMax: 0.25,
        sigmaThreshold: 0.08,
        lambdaMin: 0.0,
        k0Nullspace: v === 'no_nullspace' ? 0.0 : 4.0,
        attenuateNullspaceByDamping: false,
        lambdaRefAttenuation: 0.1,
        preferredQA: null,
      };
    }

    case 'singularity_damping': {
      const q0: Vec6 = [0.0, 0.0, 0.0, 0.0, 0.005, -0.005];
      const x0 = forwardKinematics(model, q0);
      const xDes: Vec3 = [x0[0] - 0.18, x0[1] + 0.08, x0[2] + 0.25];
      const v: SingularityVariant =
        subVariant === 'tiny_damping_1e4' || subVariant === 'adaptive_damping'
          ? subVariant
          : 'fixed_damping_010';
      return {
        experiment: 'singularity_damping',
        variant: v,
        qInit: q0,
        xDes,
        dtS: 0.02,
        steps: 120,
        kpPos: 3.0,
        kpOri: 3.0,
        weights: [2.0, 2.0, 3.0, 1.0, 1.0, 1.0],
        baseEnabled: false,
        useAdaptiveDamping: v === 'adaptive_damping',
        fixedDamping: v === 'tiny_damping_1e4' ? 1e-4 : 0.1,
        lambdaMax: 0.25,
        sigmaThreshold: 0.08,
        lambdaMin: 0.0,
        k0Nullspace: 0.0,
        attenuateNullspaceByDamping: true,
        lambdaRefAttenuation: 0.1,
        preferredQA: null,
      };
    }
  }
}

export function paramsToSimConfig(params: PlaygroundParams): SimConfig {
  return createSimConfig({
    dtS: params.dtS,
    steps: params.steps,
    kpPos: params.kpPos,
    kpOri: params.kpOri,
    weights: params.weights,
    baseEnabled: params.baseEnabled,
    useAdaptiveDamping: params.useAdaptiveDamping,
    fixedDamping: params.fixedDamping,
    lambdaMax: params.lambdaMax,
    sigmaThreshold: params.sigmaThreshold,
    lambdaMin: params.lambdaMin,
    k0Nullspace: params.k0Nullspace,
    attenuateNullspaceByDamping: params.attenuateNullspaceByDamping,
    lambdaRefAttenuation: params.lambdaRefAttenuation,
    preferredQA: params.preferredQA,
  });
}
