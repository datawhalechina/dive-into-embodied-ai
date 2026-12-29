/**
 * Pure TypeScript 6-DoF rigid-body bimanual impedance & internal-force
 * simulation core.
 *
 * Mirrors codes/practices/robot-arm/bimanual-impedance-sandbox/
 * {linalg,mechanics,controller,simulation,run_sandbox}.py with zero external
 * dependencies.
 *
 * Right-handed coordinate frame:
 *   +z up (g = [0, 0, -9.81]^T m/s^2).
 *   Object frame {O} sits at the uniform cuboid CoM; {L}/{R} align with {O}.
 *   Inward contact normals: n_L = (+1, 0, 0)^T, n_R = (-1, 0, 0)^T.
 *
 * NOTE: Only box dimensions (0.4 m cube) and grasp offsets r_L = (-0.2, 0, 0) m,
 * r_R = (0.2, 0, 0) m with R_{OL} = R_{OR} = I_3 match VLA Ch.15 Exercise 1.
 * All other parameters are idealized illustrative example values.
 */

export type Vec = number[];
export type Vec3 = [number, number, number];
export type Vec6 = [number, number, number, number, number, number];
export type Mat = number[][];

export type ControlMode =
  | 'rigid_independent'
  | 'impedance_unprotected'
  | 'impedance_protected';

export type ScenarioPresetId =
  | 'nominal'
  | 'slip_low_grip'
  | 'slip_rescue'
  | 'overlimit_cmd_95n'
  | 'overlimit_bias_2mm'
  | 'tensile_separation'
  | 'disturbance_recovery';

export const GRAVITY_MPS2 = 9.81;

export const ALL_MODES: readonly ControlMode[] = [
  'rigid_independent',
  'impedance_unprotected',
  'impedance_protected',
];

export const SCENARIO_ORDER: readonly ScenarioPresetId[] = [
  'nominal',
  'slip_low_grip',
  'slip_rescue',
  'overlimit_cmd_95n',
  'overlimit_bias_2mm',
  'tensile_separation',
  'disturbance_recovery',
];

// ============================================================================
// linalg.py — pure row-major dense linear algebra & SO(3) helpers
// ============================================================================

export function zerosVec(n: number): Vec {
  return new Array<number>(n).fill(0.0);
}

export function zerosMat(rows: number, cols: number): Mat {
  return Array.from({length: rows}, () => new Array<number>(cols).fill(0.0));
}

export function eye(n: number): Mat {
  const m = zerosMat(n, n);
  for (let i = 0; i < n; i++) {
    m[i][i] = 1.0;
  }
  return m;
}

export function diag(values: readonly number[]): Mat {
  const n = values.length;
  const m = zerosMat(n, n);
  for (let i = 0; i < n; i++) {
    m[i][i] = values[i];
  }
  return m;
}

export function cloneMat(a: readonly (readonly number[])[]): Mat {
  return a.map(row => row.map(x => Number(x)));
}

export function transpose(a: readonly (readonly number[])[]): Mat {
  if (a.length === 0) return [];
  const rows = a.length;
  const cols = a[0].length;
  const out = zerosMat(cols, rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      out[c][r] = a[r][c];
    }
  }
  return out;
}

export function matAdd(
  a: readonly (readonly number[])[],
  b: readonly (readonly number[])[],
): Mat {
  const rows = a.length;
  const cols = a[0].length;
  if (b.length !== rows || b[0].length !== cols) {
    throw new Error('Matrix shape mismatch in matAdd');
  }
  const out = zerosMat(rows, cols);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      out[r][c] = a[r][c] + b[r][c];
    }
  }
  return out;
}

export function matSub(
  a: readonly (readonly number[])[],
  b: readonly (readonly number[])[],
): Mat {
  const rows = a.length;
  const cols = a[0].length;
  if (b.length !== rows || b[0].length !== cols) {
    throw new Error('Matrix shape mismatch in matSub');
  }
  const out = zerosMat(rows, cols);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      out[r][c] = a[r][c] - b[r][c];
    }
  }
  return out;
}

export function matScale(a: readonly (readonly number[])[], s: number): Mat {
  return a.map(row => row.map(x => x * s));
}

export function matMul(
  a: readonly (readonly number[])[],
  b: readonly (readonly number[])[],
): Mat {
  const rowsA = a.length;
  const colsA = a[0].length;
  const rowsB = b.length;
  const colsB = b[0].length;
  if (colsA !== rowsB) {
    throw new Error(
      `Matrix shape mismatch in matMul: (${rowsA}, ${colsA}) x (${rowsB}, ${colsB})`,
    );
  }
  const out = zerosMat(rowsA, colsB);
  for (let i = 0; i < rowsA; i++) {
    const ai = a[i];
    const oi = out[i];
    for (let k = 0; k < colsA; k++) {
      const aik = ai[k];
      if (aik === 0.0) continue;
      const bk = b[k];
      for (let j = 0; j < colsB; j++) {
        oi[j] += aik * bk[j];
      }
    }
  }
  return out;
}

export function matVec(
  a: readonly (readonly number[])[],
  v: readonly number[],
): Vec {
  const cols = a[0].length;
  if (v.length !== cols) {
    throw new Error(
      `Shape mismatch in matVec: (${a.length}, ${cols}) x (${v.length},)`,
    );
  }
  const out = new Array<number>(a.length);
  for (let r = 0; r < a.length; r++) {
    const row = a[r];
    let acc = 0.0;
    for (let j = 0; j < cols; j++) {
      acc += row[j] * v[j];
    }
    out[r] = acc;
  }
  return out;
}

export function vecAdd(a: readonly number[], b: readonly number[]): Vec {
  if (a.length !== b.length) {
    throw new Error('Vector length mismatch in vecAdd');
  }
  return a.map((x, i) => x + b[i]);
}

export function vecSub(a: readonly number[], b: readonly number[]): Vec {
  if (a.length !== b.length) {
    throw new Error('Vector length mismatch in vecSub');
  }
  return a.map((x, i) => x - b[i]);
}

export function vecScale(a: readonly number[], s: number): Vec {
  return a.map(x => x * s);
}

export function dot(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length) {
    throw new Error('Vector length mismatch in dot');
  }
  let acc = 0.0;
  for (let i = 0; i < a.length; i++) {
    acc += a[i] * b[i];
  }
  return acc;
}

export function norm2(v: readonly number[]): number {
  let acc = 0.0;
  for (let i = 0; i < v.length; i++) {
    acc += v[i] * v[i];
  }
  return Math.sqrt(acc);
}

export function frobNorm(a: readonly (readonly number[])[]): number {
  let acc = 0.0;
  for (let r = 0; r < a.length; r++) {
    const row = a[r];
    for (let c = 0; c < row.length; c++) {
      acc += row[c] * row[c];
    }
  }
  return Math.sqrt(acc);
}

export function cross(a: readonly number[], b: readonly number[]): Vec3 {
  if (a.length !== 3 || b.length !== 3) {
    throw new Error('cross expects 3D vectors');
  }
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function skew(v: readonly number[]): Mat {
  if (v.length !== 3) {
    throw new Error('skew expects a 3D vector');
  }
  const [vx, vy, vz] = v;
  return [
    [0.0, -vz, vy],
    [vz, 0.0, -vx],
    [-vy, vx, 0.0],
  ];
}

export function unskew(s: readonly (readonly number[])[]): Vec3 {
  if (s.length !== 3 || s[0].length !== 3) {
    throw new Error('unskew expects a 3x3 matrix');
  }
  return [
    0.5 * (s[2][1] - s[1][2]),
    0.5 * (s[0][2] - s[2][0]),
    0.5 * (s[1][0] - s[0][1]),
  ];
}

export function solve(
  a: readonly (readonly number[])[],
  b: readonly number[],
): Vec {
  const n = a.length;
  if (n === 0 || a[0].length !== n || b.length !== n) {
    throw new Error('solve expects an n x n matrix and length-n vector');
  }
  const aug = a.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let pivotAbs = Math.abs(aug[col][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(aug[r][col]);
      if (val > pivotAbs) {
        pivotAbs = val;
        pivotRow = r;
      }
    }
    if (pivotAbs < 1e-15) {
      throw new Error(`Matrix is singular or nearly singular at column ${col}`);
    }
    if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }
    const rowC = aug[col];
    const invP = 1.0 / rowC[col];
    for (let j = col; j <= n; j++) {
      rowC[j] *= invP;
    }
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const rowR = aug[r];
      const factor = rowR[col];
      if (factor === 0.0) continue;
      for (let j = col; j <= n; j++) {
        rowR[j] -= factor * rowC[j];
      }
    }
  }
  return aug.map(row => row[n]);
}

export function inv(a: readonly (readonly number[])[]): Mat {
  const n = a.length;
  if (n === 0 || a[0].length !== n) {
    throw new Error('inv expects a square matrix');
  }
  const aug: Mat = a.map((row, i) => {
    const ext = new Array<number>(2 * n).fill(0.0);
    for (let j = 0; j < n; j++) ext[j] = row[j];
    ext[n + i] = 1.0;
    return ext;
  });
  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let pivotAbs = Math.abs(aug[col][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(aug[r][col]);
      if (val > pivotAbs) {
        pivotAbs = val;
        pivotRow = r;
      }
    }
    if (pivotAbs < 1e-15) {
      throw new Error(`Matrix is singular or nearly singular at column ${col}`);
    }
    if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }
    const rowC = aug[col];
    const invP = 1.0 / rowC[col];
    for (let j = col; j < 2 * n; j++) {
      rowC[j] *= invP;
    }
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const rowR = aug[r];
      const factor = rowR[col];
      if (factor === 0.0) continue;
      for (let j = col; j < 2 * n; j++) {
        rowR[j] -= factor * rowC[j];
      }
    }
  }
  return aug.map(row => row.slice(n));
}

export function so3Exp(omega: readonly number[]): Mat {
  if (omega.length !== 3) {
    throw new Error('so3Exp expects a 3D rotation vector');
  }
  const theta = norm2(omega);
  const k = skew(omega);
  const k2 = matMul(k, k);
  let a: number;
  let b: number;
  if (theta < 1e-8) {
    const t2 = theta * theta;
    a = 1.0 - t2 / 6.0 + (t2 * t2) / 120.0;
    b = 0.5 - t2 / 24.0 + (t2 * t2) / 720.0;
  } else {
    a = Math.sin(theta) / theta;
    b = (1.0 - Math.cos(theta)) / (theta * theta);
  }
  return matAdd(eye(3), matAdd(matScale(k, a), matScale(k2, b)));
}

export function so3Log(r: readonly (readonly number[])[]): Vec3 {
  if (r.length !== 3 || r[0].length !== 3) {
    throw new Error('so3Log expects a 3x3 matrix');
  }
  const trace = r[0][0] + r[1][1] + r[2][2];
  const cosTheta = Math.max(-1.0, Math.min(1.0, 0.5 * (trace - 1.0)));
  const theta = Math.acos(cosTheta);

  if (theta < 1e-7) {
    return unskew(r);
  }

  if (Math.PI - theta < 1e-4) {
    const diagVals = [
      0.5 * (r[0][0] + 1.0),
      0.5 * (r[1][1] + 1.0),
      0.5 * (r[2][2] + 1.0),
    ];
    let idx = 0;
    if (diagVals[1] > diagVals[idx]) idx = 1;
    if (diagVals[2] > diagVals[idx]) idx = 2;
    let axis: Vec = [0.0, 0.0, 0.0];
    axis[idx] = Math.sqrt(Math.max(0.0, diagVals[idx]));
    if (axis[idx] > 1e-12) {
      for (let j = 0; j < 3; j++) {
        if (j !== idx) {
          axis[j] = (0.25 * (r[idx][j] + r[j][idx])) / axis[idx];
        }
      }
      const n = norm2(axis);
      if (n > 0.0) {
        axis = vecScale(axis, 1.0 / n);
      }
    }
    return vecScale(axis, theta) as Vec3;
  }

  const scale = theta / (2.0 * Math.sin(theta));
  return [
    scale * (r[2][1] - r[1][2]),
    scale * (r[0][2] - r[2][0]),
    scale * (r[1][0] - r[0][1]),
  ];
}

export function orthonormalizeSo3(r: readonly (readonly number[])[]): Mat {
  const c0 = [r[0][0], r[1][0], r[2][0]];
  const n0 = norm2(c0);
  if (n0 < 1e-12) return eye(3);
  const u0 = vecScale(c0, 1.0 / n0);

  let c1 = [r[0][1], r[1][1], r[2][1]];
  c1 = vecSub(c1, vecScale(u0, dot(u0, c1)));
  const n1 = norm2(c1);
  if (n1 < 1e-12) return eye(3);
  const u1 = vecScale(c1, 1.0 / n1);

  const u2 = cross(u0, u1);
  return [
    [u0[0], u1[0], u2[0]],
    [u0[1], u1[1], u2[1]],
    [u0[2], u1[2], u2[2]],
  ];
}

// ============================================================================
// mechanics.py — rigid box geometry, grasp matrix, weighted pinv, contacts
// ============================================================================

export interface BimanualParams {
  readonly sizeXyz: Vec3;
  readonly massKg: number;
  readonly gravityMps2: number;
  readonly rLeft: Vec3;
  readonly rRight: Vec3;
  readonly rotOL: readonly [Vec3, Vec3, Vec3];
  readonly rotOR: readonly [Vec3, Vec3, Vec3];
  readonly normalLeft: Vec3;
  readonly normalRight: Vec3;
  readonly muStatic: number;
  readonly muKineticRatio: number;
  readonly fIntMaxN: number;
  readonly maxSlipM: number;
  readonly charLengthM: number;
}

export const DEFAULT_PARAMS: BimanualParams = {
  sizeXyz: [0.4, 0.4, 0.4],
  massKg: 2.0,
  gravityMps2: GRAVITY_MPS2,
  rLeft: [-0.2, 0.0, 0.0],
  rRight: [0.2, 0.0, 0.0],
  rotOL: [
    [1.0, 0.0, 0.0],
    [0.0, 1.0, 0.0],
    [0.0, 0.0, 1.0],
  ],
  rotOR: [
    [1.0, 0.0, 0.0],
    [0.0, 1.0, 0.0],
    [0.0, 0.0, 1.0],
  ],
  normalLeft: [1.0, 0.0, 0.0],
  normalRight: [-1.0, 0.0, 0.0],
  muStatic: 0.5,
  muKineticRatio: 0.85,
  fIntMaxN: 60.0,
  maxSlipM: 0.03,
  charLengthM: 0.2,
};

export function inertiaDiag(p: BimanualParams): Vec3 {
  const [lx, ly, lz] = p.sizeXyz;
  const c = p.massKg / 12.0;
  return [
    c * (ly * ly + lz * lz),
    c * (lx * lx + lz * lz),
    c * (lx * lx + ly * ly),
  ];
}

export function inertiaMat(p: BimanualParams): Mat {
  return diag(inertiaDiag(p));
}

export function muKinetic(p: BimanualParams): number {
  return p.muStatic * p.muKineticRatio;
}

export function buildSingleGraspMatrix(
  rI: readonly number[],
  rotOI: readonly (readonly number[])[],
): Mat {
  const rSkewRot = matMul(skew(rI), rotOI);
  const gI = zerosMat(6, 6);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      gI[row][col] = rotOI[row][col];
      gI[row + 3][col] = rSkewRot[row][col];
      gI[row + 3][col + 3] = rotOI[row][col];
    }
  }
  return gI;
}

export function buildGraspMatrix(
  rLeft: readonly number[],
  rRight: readonly number[],
  rotOL?: readonly (readonly number[])[],
  rotOR?: readonly (readonly number[])[],
): Mat {
  const id3 = eye(3);
  const gl = buildSingleGraspMatrix(rLeft, rotOL ?? id3);
  const gr = buildSingleGraspMatrix(rRight, rotOR ?? id3);
  return gl.map((row, r) => [...row, ...gr[r]]);
}

export function buildWeightMatrix(charLength: number | null = null): Mat {
  if (charLength === null) {
    return eye(12);
  }
  if (charLength <= 0.0 || !Number.isFinite(charLength)) {
    throw new Error('charLength must be a positive finite scalar');
  }
  const invLc2 = 1.0 / (charLength * charLength);
  return diag([
    1.0,
    1.0,
    1.0,
    invLc2,
    invLc2,
    invLc2,
    1.0,
    1.0,
    1.0,
    invLc2,
    invLc2,
    invLc2,
  ]);
}

export function weightedRightPseudoinverse(
  g: readonly (readonly number[])[],
  w: readonly (readonly number[])[],
): Mat {
  const wInv = inv(w);
  const gt = transpose(g);
  const wInvGt = matMul(wInv, gt);
  const inner = matMul(g, wInvGt);
  const innerInv = inv(inner);
  return matMul(wInvGt, innerInv);
}

export function nullspaceProjector(
  g: readonly (readonly number[])[],
  gPinv: readonly (readonly number[])[],
): Mat {
  return matSub(eye(12), matMul(gPinv, g));
}

export function buildInternalSqueezeEta(
  squeezeForceN: number,
  normalLeft: readonly number[] = [1.0, 0.0, 0.0],
  normalRight: readonly number[] = [-1.0, 0.0, 0.0],
): Vec {
  return [
    normalLeft[0] * squeezeForceN,
    normalLeft[1] * squeezeForceN,
    normalLeft[2] * squeezeForceN,
    0.0,
    0.0,
    0.0,
    normalRight[0] * squeezeForceN,
    normalRight[1] * squeezeForceN,
    normalRight[2] * squeezeForceN,
    0.0,
    0.0,
    0.0,
  ];
}

export function decomposeWrench(
  wObjDes: readonly number[],
  eta: readonly number[],
  g: readonly (readonly number[])[],
  gPinv: readonly (readonly number[])[],
): [Vec, Vec, Vec] {
  const fMotion = matVec(gPinv, wObjDes);
  const proj = nullspaceProjector(g, gPinv);
  const fInt = matVec(proj, eta);
  const fTotal = fMotion.map((m, i) => m + fInt[i]);
  return [fTotal, fMotion, fInt];
}

export function powerConservationError(
  g: readonly (readonly number[])[],
  fC: readonly number[],
  vObj: readonly number[],
): number {
  const vContacts = matVec(transpose(g), vObj);
  const wObj = matVec(g, fC);
  const pContacts = dot(fC, vContacts);
  const pObj = dot(wObj, vObj);
  return Math.abs(pContacts - pObj);
}

export interface ContactCheck {
  readonly normalForceN: number;
  readonly tangentialForceN: number;
  readonly frictionUtil: number;
  readonly separated: boolean;
  readonly frictionViolated: boolean;
  readonly appliedWrench: Vec;
  readonly tangentialVec: Vec3;
  readonly tangentialDeficitVec: Vec3;
}

export function evaluateContact(
  wrenchI: readonly number[],
  inwardNormal: readonly number[],
  muStaticVal: number,
  muKineticVal: number,
  wasSlipping = false,
): ContactCheck {
  const nNorm = norm2(inwardNormal);
  if (nNorm < 1e-12) {
    throw new Error('inwardNormal must be non-zero');
  }
  const nHat = vecScale(inwardNormal, 1.0 / nNorm);

  const fVec: Vec = [wrenchI[0], wrenchI[1], wrenchI[2]];
  const tauVec: Vec = [wrenchI[3], wrenchI[4], wrenchI[5]];

  const fN = dot(fVec, nHat);
  const fTVec = vecSub(fVec, vecScale(nHat, fN)) as Vec3;
  const fT = norm2(fTVec);

  if (fN <= 0.0) {
    return {
      normalForceN: fN,
      tangentialForceN: fT,
      frictionUtil: fT > 0.0 ? Infinity : 0.0,
      separated: true,
      frictionViolated: fT > 1e-12,
      appliedWrench: zerosVec(6),
      tangentialVec: fTVec,
      tangentialDeficitVec: fTVec,
    };
  }

  const limitStatic = muStaticVal * fN;
  const limitKinetic = muKineticVal * fN;
  const util = fT / Math.max(limitStatic, 1e-12);
  const slipNow =
    fT > limitStatic + 1e-12 || (wasSlipping && fT > limitKinetic + 1e-12);

  if (slipNow) {
    const scale = limitKinetic / Math.max(fT, 1e-12);
    const fTApplied = vecScale(fTVec, scale);
    const fApplied = [
      fN * nHat[0] + fTApplied[0],
      fN * nHat[1] + fTApplied[1],
      fN * nHat[2] + fTApplied[2],
    ];
    const deficit = vecSub(fTVec, fTApplied) as Vec3;
    return {
      normalForceN: fN,
      tangentialForceN: fT,
      frictionUtil: util,
      separated: false,
      frictionViolated: true,
      appliedWrench: [...fApplied, ...tauVec],
      tangentialVec: fTVec,
      tangentialDeficitVec: deficit,
    };
  }

  return {
    normalForceN: fN,
    tangentialForceN: fT,
    frictionUtil: util,
    separated: false,
    frictionViolated: false,
    appliedWrench: [...fVec, ...tauVec],
    tangentialVec: fTVec,
    tangentialDeficitVec: [0.0, 0.0, 0.0],
  };
}

// ============================================================================
// controller.py — three control modes + nullspace clamp + adaptive squeeze
// ============================================================================

export interface ControllerConfig {
  readonly mode: ControlMode;
  readonly kRigidPos: number;
  readonly dRigidPos: number;
  readonly kRigidRot: number;
  readonly dRigidRot: number;
  readonly kObjPos: number;
  readonly dObjPos: number;
  readonly kObjRot: number;
  readonly dObjRot: number;
  readonly fGripDesN: number;
  readonly adaptiveSqueeze: boolean;
  readonly utilTrigger: number;
  readonly squeezeSafetyFactor: number;
  readonly muEstimate: number;
  readonly squeezeRateLimitNps: number;
}

export const DEFAULT_CONTROLLER_CONFIG: ControllerConfig = {
  mode: 'impedance_protected',
  kRigidPos: 80000.0,
  dRigidPos: 400.0,
  kRigidRot: 400.0,
  dRigidRot: 20.0,
  kObjPos: 400.0,
  dObjPos: 60.0,
  kObjRot: 18.0,
  dObjRot: 3.0,
  fGripDesN: 35.0,
  adaptiveSqueeze: false,
  utilTrigger: 0.85,
  squeezeSafetyFactor: 1.25,
  muEstimate: 0.5,
  squeezeRateLimitNps: 500.0,
};

export interface ControlOutput {
  readonly fCmd12: Vec;
  readonly fMotion12: Vec;
  readonly fInt12: Vec;
  readonly wObjDes: Vec;
  readonly clampAlpha: number;
  readonly clamped: boolean;
  readonly adaptiveActive: boolean;
  readonly fGripStateN: number;
}

export class BimanualController {
  readonly params: BimanualParams;
  readonly config: ControllerConfig;
  readonly g: Mat;
  readonly w: Mat;
  readonly gPinv: Mat;
  readonly proj: Mat;
  fGripStateN: number;

  constructor(params: BimanualParams, config: ControllerConfig) {
    this.params = params;
    this.config = config;
    this.g = buildGraspMatrix(
      params.rLeft,
      params.rRight,
      params.rotOL,
      params.rotOR,
    );
    this.w = buildWeightMatrix(params.charLengthM);
    this.gPinv = weightedRightPseudoinverse(this.g, this.w);
    this.proj = nullspaceProjector(this.g, this.gPinv);
    this.fGripStateN = config.fGripDesN;
  }

  reset(): void {
    this.fGripStateN = this.config.fGripDesN;
  }

  compute(
    posW: readonly number[],
    rotWO: readonly (readonly number[])[],
    velW: readonly number[],
    omegaO: readonly number[],
    posDesW: readonly number[],
    rotDesWO: readonly (readonly number[])[],
    velDesW: readonly number[],
    accDesW: readonly number[],
    omegaDesO: readonly number[],
    alphaDesO: readonly number[],
    biasRightO: readonly number[],
    dt: number,
  ): ControlOutput {
    const p = this.params;
    const c = this.config;
    const rotOW = transpose(rotWO);

    if (c.mode === 'rigid_independent') {
      return this.computeRigid(
        posW,
        rotWO,
        rotOW,
        velW,
        omegaO,
        posDesW,
        rotDesWO,
        velDesW,
        accDesW,
        omegaDesO,
        alphaDesO,
        biasRightO,
      );
    }

    const posErrW = vecSub(
      posDesW,
      vecAdd(posW, matVec(rotWO, vecScale(biasRightO, 0.5))),
    );
    const posErrO = matVec(rotOW, posErrW);
    const velErrO = matVec(rotOW, vecSub(velDesW, velW));

    const rotErrMat = matMul(rotOW, rotDesWO);
    const rotErrO = so3Log(rotErrMat);
    const omegaErrO = vecSub(omegaDesO, omegaO);

    const gW = [0.0, 0.0, -p.gravityMps2];
    const fFfW = vecScale(vecSub(accDesW, gW), p.massKg);
    const fFfO = matVec(rotOW, fFfW);

    const inertia = inertiaMat(p);
    const mFfO = vecAdd(
      matVec(inertia, alphaDesO),
      cross(omegaO, matVec(inertia, omegaO)),
    );

    const fObjDes: Vec = [
      c.kObjPos * posErrO[0] + c.dObjPos * velErrO[0] + fFfO[0],
      c.kObjPos * posErrO[1] + c.dObjPos * velErrO[1] + fFfO[1],
      c.kObjPos * posErrO[2] + c.dObjPos * velErrO[2] + fFfO[2],
    ];
    const mObjDes: Vec = [
      c.kObjRot * rotErrO[0] + c.dObjRot * omegaErrO[0] + mFfO[0],
      c.kObjRot * rotErrO[1] + c.dObjRot * omegaErrO[1] + mFfO[1],
      c.kObjRot * rotErrO[2] + c.dObjRot * omegaErrO[2] + mFfO[2],
    ];
    const wObjDes: Vec = [...fObjDes, ...mObjDes];

    const fMotion = matVec(this.gPinv, wObjDes);
    let adaptiveActive = false;

    if (c.mode === 'impedance_protected' && c.adaptiveSqueeze) {
      const etaCur = buildInternalSqueezeEta(
        this.fGripStateN,
        p.normalLeft,
        p.normalRight,
      );
      const fIntCur = matVec(this.proj, etaCur);
      const fEst = fMotion.map((m, i) => m + fIntCur[i]);

      let maxReq = c.fGripDesN;
      const arms: readonly [number, Vec3][] = [
        [0, p.normalLeft],
        [6, p.normalRight],
      ];
      for (const [offset, nVec] of arms) {
        const fi = fEst.slice(offset, offset + 3);
        const fn = dot(fi, nVec);
        const ftVec = vecSub(fi, vecScale(nVec, fn));
        const ft = norm2(ftVec);
        const util = ft / Math.max(c.muEstimate * Math.max(fn, 1e-6), 1e-6);
        if (fn <= 0.0 || util > c.utilTrigger) {
          const req = (c.squeezeSafetyFactor * ft) / Math.max(c.muEstimate, 1e-6);
          if (req > maxReq) {
            maxReq = req;
            adaptiveActive = true;
          }
        }
      }

      const targetGrip = Math.min(maxReq, p.fIntMaxN);
      if (targetGrip > this.fGripStateN) {
        const maxStep = c.squeezeRateLimitNps * dt;
        this.fGripStateN = Math.min(targetGrip, this.fGripStateN + maxStep);
        adaptiveActive = true;
      }
    }

    const eta = buildInternalSqueezeEta(
      this.fGripStateN,
      p.normalLeft,
      p.normalRight,
    );
    const fIntRaw = matVec(this.proj, eta);

    let alpha = 1.0;
    let clamped = false;
    if (c.mode === 'impedance_protected') {
      alpha = this.computeNullspaceClampAlpha(fMotion, fIntRaw, p.fIntMaxN);
      clamped = alpha < 1.0 - 1e-12;
    }

    const fInt = vecScale(fIntRaw, alpha);
    const fCmd = fMotion.map((m, i) => m + fInt[i]);
    return {
      fCmd12: fCmd,
      fMotion12: fMotion,
      fInt12: fInt,
      wObjDes,
      clampAlpha: alpha,
      clamped,
      adaptiveActive,
      fGripStateN: this.fGripStateN,
    };
  }

  private computeNullspaceClampAlpha(
    fMotion: readonly number[],
    fIntRaw: readonly number[],
    fIntMax: number,
  ): number {
    let alpha = 1.0;
    const p = this.params;
    const arms: readonly [number, Vec3][] = [
      [0, p.normalLeft],
      [6, p.normalRight],
    ];
    for (const [offset, nVec] of arms) {
      const fnInt = dot(fIntRaw.slice(offset, offset + 3), nVec);
      if (fnInt > 1e-12) {
        alpha = Math.min(alpha, fIntMax / fnInt);
        const fnMot = dot(fMotion.slice(offset, offset + 3), nVec);
        if (fnMot + fnInt > fIntMax) {
          const rem = Math.max(0.0, fIntMax - fnMot);
          alpha = Math.min(alpha, rem / fnInt);
        }
      }
    }
    return Math.max(0.0, Math.min(1.0, alpha));
  }

  private computeRigid(
    posW: readonly number[],
    rotWO: readonly (readonly number[])[],
    rotOW: readonly (readonly number[])[],
    velW: readonly number[],
    omegaO: readonly number[],
    posDesW: readonly number[],
    rotDesWO: readonly (readonly number[])[],
    velDesW: readonly number[],
    accDesW: readonly number[],
    omegaDesO: readonly number[],
    alphaDesO: readonly number[],
    biasRightO: readonly number[],
  ): ControlOutput {
    const p = this.params;
    const c = this.config;

    const gW = [0.0, 0.0, -p.gravityMps2];
    const fFfHalfO = matVec(
      rotOW,
      vecScale(vecSub(accDesW, gW), 0.5 * p.massKg),
    );
    const rotErrO = so3Log(matMul(rotOW, rotDesWO));
    const omegaErrO = vecSub(omegaDesO, omegaO);
    const inertia = inertiaMat(p);
    const mFfHalfO = vecScale(
      vecAdd(
        matVec(inertia, alphaDesO),
        cross(omegaO, matVec(inertia, omegaO)),
      ),
      0.5,
    );

    const wrenches: Vec = [];
    const armSpecs: readonly [Vec3, readonly number[], Vec3][] = [
      [p.rLeft, [0.0, 0.0, 0.0], p.normalLeft],
      [p.rRight, biasRightO, p.normalRight],
    ];
    for (const [rI, biasI, nI] of armSpecs) {
      const pIW = vecAdd(posW, matVec(rotWO, rI));
      const pIDesW = vecAdd(posDesW, matVec(rotDesWO, vecAdd(rI, biasI)));
      const vIW = vecAdd(velW, matVec(rotWO, cross(omegaO, rI)));
      const vIDesW = vecAdd(velDesW, matVec(rotDesWO, cross(omegaDesO, rI)));

      const ePosO = matVec(rotOW, vecSub(pIDesW, pIW));
      const eVelO = matVec(rotOW, vecSub(vIDesW, vIW));

      for (let k = 0; k < 3; k++) {
        wrenches.push(
          c.kRigidPos * ePosO[k] +
            c.dRigidPos * eVelO[k] +
            fFfHalfO[k] +
            c.fGripDesN * nI[k],
        );
      }
      for (let k = 0; k < 3; k++) {
        wrenches.push(
          0.5 * (c.kRigidRot * rotErrO[k] + c.dRigidRot * omegaErrO[k]) +
            mFfHalfO[k],
        );
      }
    }

    const wObjEff = matVec(this.g, wrenches);
    return {
      fCmd12: wrenches,
      fMotion12: wrenches,
      fInt12: zerosVec(12),
      wObjDes: wObjEff,
      clampAlpha: 1.0,
      clamped: false,
      adaptiveActive: false,
      fGripStateN: c.fGripDesN,
    };
  }
}

// ============================================================================
// simulation.py — 500 Hz RK4 rigid-body simulation & events
// ============================================================================

export interface DisturbanceEvent {
  readonly tStart: number;
  readonly tEnd: number;
  readonly forceW: Vec3;
  readonly torqueO: Vec3;
}

export interface BiasEvent {
  readonly tStart: number;
  readonly tEnd: number;
  readonly offsetO: Vec3;
}

export interface SimulationConfig {
  readonly name: string;
  readonly dtS: number;
  readonly durationS: number;
  readonly moveDurationS: number;
  readonly startPosW: Vec3;
  readonly goalPosW: Vec3;
  readonly dropZMarginM: number;
  readonly params: BimanualParams;
  readonly controller: ControllerConfig;
  readonly disturbances: readonly DisturbanceEvent[];
  readonly biases: readonly BiasEvent[];
}

export interface TraceSample {
  readonly tick: number;
  readonly t: number;
  readonly posW: Vec3;
  readonly desW: Vec3;
  readonly rotWO: Mat;
  readonly posErrM: number;
  readonly fnLeftN: number;
  readonly fnRightN: number;
  readonly ftLeftN: number;
  readonly ftRightN: number;
  readonly ftLeftVec: Vec3;
  readonly ftRightVec: Vec3;
  readonly fMotLeftN: number;
  readonly fMotRightN: number;
  readonly fIntLeftN: number;
  readonly fIntRightN: number;
  readonly utilLeft: number;
  readonly utilRight: number;
  readonly utilMax: number;
  readonly slipDispLeftM: number;
  readonly slipDispRightM: number;
  readonly slipDispM: number;
  readonly separatedLeft: boolean;
  readonly separatedRight: boolean;
  readonly separated: boolean;
  readonly slipViolatedLeft: boolean;
  readonly slipViolatedRight: boolean;
  readonly clamped: boolean;
  readonly clampAlpha: number;
  readonly adaptiveActive: boolean;
  readonly fGripStateN: number;
  readonly fExtW: Vec3;
  readonly mExtO: Vec3;
  readonly biasRO: Vec3;
  readonly wObjDes: Vec6;
}

export interface SimulationResult {
  readonly case: string;
  readonly mode: ControlMode;
  readonly adaptiveSqueeze: boolean;
  readonly ticks: number;
  readonly dropped: boolean;
  readonly dropReason: 'ok' | 'slip_exceeded' | 'object_dropped';
  readonly slipViolated: boolean;
  readonly slipTicks: number;
  readonly maxSlipDispM: number;
  readonly separated: boolean;
  readonly separatedTicks: number;
  readonly overlimit: boolean;
  readonly overlimitTicks: number;
  readonly clampTicks: number;
  readonly adaptiveTicks: number;
  readonly maxNormalForceN: number;
  readonly minNormalForceN: number;
  readonly maxInternalForceN: number;
  readonly maxFrictionUtil: number;
  readonly maxPosErrM: number;
  readonly finalPosErrM: number;
  readonly maxNullspaceRes: number;
  readonly trajectory: readonly TraceSample[];
}

export function minJerkSample(
  t: number,
  tMove: number,
  p0: readonly number[],
  p1: readonly number[],
): [Vec3, Vec3, Vec3] {
  if (t <= 0.0) {
    return [[p0[0], p0[1], p0[2]], [0.0, 0.0, 0.0], [0.0, 0.0, 0.0]];
  }
  if (t >= tMove || tMove <= 0.0) {
    return [[p1[0], p1[1], p1[2]], [0.0, 0.0, 0.0], [0.0, 0.0, 0.0]];
  }
  const s = t / tMove;
  const s2 = s * s;
  const s3 = s2 * s;
  const s4 = s3 * s;
  const s5 = s4 * s;
  const posB = 10.0 * s3 - 15.0 * s4 + 6.0 * s5;
  const velB = (30.0 * s2 - 60.0 * s3 + 30.0 * s4) / tMove;
  const accB = (60.0 * s - 180.0 * s2 + 120.0 * s3) / (tMove * tMove);
  const delta = vecSub(p1, p0);
  return [
    vecAdd(p0, vecScale(delta, posB)) as Vec3,
    vecScale(delta, velB) as Vec3,
    vecScale(delta, accB) as Vec3,
  ];
}

function activeDisturbance(
  t: number,
  events: readonly DisturbanceEvent[],
): [Vec3, Vec3] {
  let fW: Vec = [0.0, 0.0, 0.0];
  let mO: Vec = [0.0, 0.0, 0.0];
  for (const ev of events) {
    if (ev.tStart <= t && t < ev.tEnd) {
      fW = vecAdd(fW, ev.forceW);
      mO = vecAdd(mO, ev.torqueO);
    }
  }
  return [fW as Vec3, mO as Vec3];
}

function activeBias(t: number, events: readonly BiasEvent[]): Vec3 {
  let bias: Vec = [0.0, 0.0, 0.0];
  for (const ev of events) {
    if (ev.tStart <= t && t < ev.tEnd) {
      bias = vecAdd(bias, ev.offsetO);
    }
  }
  return bias as Vec3;
}

function rk4RigidBodyStep(
  posW: readonly number[],
  rotWO: readonly (readonly number[])[],
  velW: readonly number[],
  omegaO: readonly number[],
  wAppliedO: readonly number[],
  fExtW: readonly number[],
  mExtO: readonly number[],
  mass: number,
  inertia: Mat,
  gravityMps2: number,
  dt: number,
): [Vec, Mat, Vec, Vec] {
  const fAppO = wAppliedO.slice(0, 3);
  const mAppO = wAppliedO.slice(3, 6);
  const gW = [0.0, 0.0, -gravityMps2];
  const mTotalO = vecAdd(mAppO, mExtO);

  const deriv = (
    r: readonly (readonly number[])[],
    v: readonly number[],
    w: readonly number[],
  ): [Vec, Mat, Vec, Vec] => {
    const dpos = [...v];
    const drot = matMul(r, skew(w));
    const fNetW = vecAdd(matVec(r, fAppO), vecAdd(vecScale(gW, mass), fExtW));
    const dvel = vecScale(fNetW, 1.0 / mass);
    const rhs = vecSub(mTotalO, cross(w, matVec(inertia, w)));
    const domega = solve(inertia, rhs);
    return [dpos, drot, dvel, domega];
  };

  const [k1p, k1r, k1v, k1w] = deriv(rotWO, velW, omegaO);
  const [k2p, k2r, k2v, k2w] = deriv(
    matAdd(rotWO, matScale(k1r, 0.5 * dt)),
    vecAdd(velW, vecScale(k1v, 0.5 * dt)),
    vecAdd(omegaO, vecScale(k1w, 0.5 * dt)),
  );
  const [k3p, k3r, k3v, k3w] = deriv(
    matAdd(rotWO, matScale(k2r, 0.5 * dt)),
    vecAdd(velW, vecScale(k2v, 0.5 * dt)),
    vecAdd(omegaO, vecScale(k2w, 0.5 * dt)),
  );
  const [k4p, k4r, k4v, k4w] = deriv(
    matAdd(rotWO, matScale(k3r, dt)),
    vecAdd(velW, vecScale(k3v, dt)),
    vecAdd(omegaO, vecScale(k3w, dt)),
  );

  const c = dt / 6.0;
  const newPos = [
    posW[0] + c * (k1p[0] + 2.0 * k2p[0] + 2.0 * k3p[0] + k4p[0]),
    posW[1] + c * (k1p[1] + 2.0 * k2p[1] + 2.0 * k3p[1] + k4p[1]),
    posW[2] + c * (k1p[2] + 2.0 * k2p[2] + 2.0 * k3p[2] + k4p[2]),
  ];
  const newRot = zerosMat(3, 3);
  for (let r = 0; r < 3; r++) {
    for (let col = 0; col < 3; col++) {
      newRot[r][col] =
        rotWO[r][col] +
        c *
          (k1r[r][col] +
            2.0 * k2r[r][col] +
            2.0 * k3r[r][col] +
            k4r[r][col]);
    }
  }
  const newVel = [
    velW[0] + c * (k1v[0] + 2.0 * k2v[0] + 2.0 * k3v[0] + k4v[0]),
    velW[1] + c * (k1v[1] + 2.0 * k2v[1] + 2.0 * k3v[1] + k4v[1]),
    velW[2] + c * (k1v[2] + 2.0 * k2v[2] + 2.0 * k3v[2] + k4v[2]),
  ];
  const newOmega = [
    omegaO[0] + c * (k1w[0] + 2.0 * k2w[0] + 2.0 * k3w[0] + k4w[0]),
    omegaO[1] + c * (k1w[1] + 2.0 * k2w[1] + 2.0 * k3w[1] + k4w[1]),
    omegaO[2] + c * (k1w[2] + 2.0 * k2w[2] + 2.0 * k3w[2] + k4w[2]),
  ];
  return [newPos, orthonormalizeSo3(newRot), newVel, newOmega];
}

export function createBaseSimConfig(
  overrides: Partial<SimulationConfig> = {},
): SimulationConfig {
  return {
    name: 'nominal',
    dtS: 0.002,
    durationS: 2.5,
    moveDurationS: 1.5,
    startPosW: [0.0, 0.0, 0.5],
    goalPosW: [0.35, 0.15, 0.7],
    dropZMarginM: 0.15,
    params: DEFAULT_PARAMS,
    controller: DEFAULT_CONTROLLER_CONFIG,
    disturbances: [],
    biases: [],
    ...overrides,
  };
}

export function runSimulation(config: SimulationConfig): SimulationResult {
  const p = config.params;
  const c = config.controller;
  const dt = config.dtS;
  const steps = Math.round(config.durationS / dt);
  const muK = muKinetic(p);

  const g = buildGraspMatrix(p.rLeft, p.rRight, p.rotOL, p.rotOR);
  const inertia = inertiaMat(p);
  const controller = new BimanualController(p, c);

  let posW: Vec = [...config.startPosW];
  let rotWO: Mat = eye(3);
  let velW: Vec = [0.0, 0.0, 0.0];
  let omegaO: Vec = [0.0, 0.0, 0.0];
  const rotDesWO: Mat = eye(3);
  const omegaDesO: Vec = [0.0, 0.0, 0.0];
  const alphaDesO: Vec = [0.0, 0.0, 0.0];

  const slipVel: [Vec, Vec] = [
    [0.0, 0.0, 0.0],
    [0.0, 0.0, 0.0],
  ];
  const slipDisp: [number, number] = [0.0, 0.0];
  const wasSlipping: [boolean, boolean] = [false, false];

  let dropped = false;
  let dropReason: 'ok' | 'slip_exceeded' | 'object_dropped' = 'ok';
  let slipTicks = 0;
  let separatedTicks = 0;
  let overlimitTicks = 0;
  let clampTicks = 0;
  let adaptiveTicks = 0;
  let maxNormal = 0.0;
  let minNormal = Infinity;
  let maxInternal = 0.0;
  let maxFricUtil = 0.0;
  let maxPosErr = 0.0;
  let finalPosErr = 0.0;
  let maxNullRes = 0.0;
  let ticksRun = 0;

  const trajectory: TraceSample[] = [];

  for (let tick = 0; tick < steps; tick++) {
    const t = tick * dt;
    const [posDesW, velDesW, accDesW] = minJerkSample(
      t,
      config.moveDurationS,
      config.startPosW,
      config.goalPosW,
    );
    const [fExtW, mExtO] = activeDisturbance(t, config.disturbances);
    const biasRO = activeBias(t, config.biases);

    const out = controller.compute(
      posW,
      rotWO,
      velW,
      omegaO,
      posDesW,
      rotDesWO,
      velDesW,
      accDesW,
      omegaDesO,
      alphaDesO,
      biasRO,
      dt,
    );

    const fMotLeftN = dot(out.fMotion12.slice(0, 3), p.normalLeft);
    const fMotRightN = dot(out.fMotion12.slice(6, 9), p.normalRight);
    const fIntLeftN = dot(out.fInt12.slice(0, 3), p.normalLeft);
    const fIntRightN = dot(out.fInt12.slice(6, 9), p.normalRight);

    if (c.mode !== 'rigid_independent') {
      const nullRes = norm2(matVec(g, out.fInt12));
      if (nullRes > maxNullRes) maxNullRes = nullRes;
      maxInternal = Math.max(maxInternal, fIntLeftN, fIntRightN);
    }

    if (out.clamped) clampTicks += 1;
    if (out.adaptiveActive) adaptiveTicks += 1;

    const chkL = evaluateContact(
      out.fCmd12.slice(0, 6),
      p.normalLeft,
      p.muStatic,
      muK,
      wasSlipping[0],
    );
    const chkR = evaluateContact(
      out.fCmd12.slice(6, 12),
      p.normalRight,
      p.muStatic,
      muK,
      wasSlipping[1],
    );

    const tickMaxN = Math.max(chkL.normalForceN, chkR.normalForceN);
    const tickMinN = Math.min(chkL.normalForceN, chkR.normalForceN);
    maxNormal = Math.max(maxNormal, tickMaxN);
    minNormal = Math.min(minNormal, tickMinN);
    maxFricUtil = Math.max(maxFricUtil, chkL.frictionUtil, chkR.frictionUtil);

    if (chkL.separated || chkR.separated) separatedTicks += 1;
    if (chkL.frictionViolated || chkR.frictionViolated) slipTicks += 1;
    if (tickMaxN > p.fIntMaxN + 1e-9) overlimitTicks += 1;

    const mEff = 0.5 * p.massKg;
    const checks: readonly [ContactCheck, ContactCheck] = [chkL, chkR];
    for (let idx = 0; idx < 2; idx++) {
      const chk = checks[idx];
      if (chk.separated) {
        wasSlipping[idx] = true;
        const aGravO = matVec(transpose(rotWO), [0.0, 0.0, -p.gravityMps2]);
        slipVel[idx] = vecAdd(slipVel[idx], vecScale(aGravO, dt));
        slipDisp[idx] += norm2(slipVel[idx]) * dt;
      } else if (chk.frictionViolated) {
        wasSlipping[idx] = true;
        const aSlip = vecScale(chk.tangentialDeficitVec, 1.0 / mEff);
        slipVel[idx] = vecAdd(slipVel[idx], vecScale(aSlip, dt));
        slipDisp[idx] += norm2(slipVel[idx]) * dt;
      } else if (wasSlipping[idx]) {
        const ft = norm2(chk.tangentialVec);
        const brakeF = Math.max(0.0, muK * chk.normalForceN - ft);
        const vMag = norm2(slipVel[idx]);
        const dv = (brakeF / mEff) * dt;
        if (vMag <= dv || vMag < 1e-9) {
          slipVel[idx] = [0.0, 0.0, 0.0];
          wasSlipping[idx] = false;
        } else {
          slipVel[idx] = vecScale(slipVel[idx], (vMag - dv) / vMag);
          slipDisp[idx] += norm2(slipVel[idx]) * dt;
        }
      }
    }

    const samplePosW: Vec3 = [posW[0], posW[1], posW[2]];
    const sampleRotWO = cloneMat(rotWO);

    const fApplied12 = [...chkL.appliedWrench, ...chkR.appliedWrench];
    const wAppliedO = matVec(g, fApplied12);

    [posW, rotWO, velW, omegaO] = rk4RigidBodyStep(
      posW,
      rotWO,
      velW,
      omegaO,
      wAppliedO,
      fExtW,
      mExtO,
      p.massKg,
      inertia,
      p.gravityMps2,
      dt,
    );

    const posErr = norm2(vecSub(posDesW, posW));
    maxPosErr = Math.max(maxPosErr, posErr);
    finalPosErr = posErr;
    ticksRun = tick + 1;

    trajectory.push({
      tick,
      t,
      posW: samplePosW,
      desW: posDesW,
      rotWO: sampleRotWO,
      posErrM: posErr,
      fnLeftN: chkL.normalForceN,
      fnRightN: chkR.normalForceN,
      ftLeftN: chkL.tangentialForceN,
      ftRightN: chkR.tangentialForceN,
      ftLeftVec: chkL.tangentialVec,
      ftRightVec: chkR.tangentialVec,
      fMotLeftN,
      fMotRightN,
      fIntLeftN,
      fIntRightN,
      utilLeft: chkL.frictionUtil,
      utilRight: chkR.frictionUtil,
      utilMax: Math.max(chkL.frictionUtil, chkR.frictionUtil),
      slipDispLeftM: slipDisp[0],
      slipDispRightM: slipDisp[1],
      slipDispM: Math.max(slipDisp[0], slipDisp[1]),
      separatedLeft: chkL.separated,
      separatedRight: chkR.separated,
      separated: chkL.separated || chkR.separated,
      slipViolatedLeft: chkL.frictionViolated,
      slipViolatedRight: chkR.frictionViolated,
      clamped: out.clamped,
      clampAlpha: out.clampAlpha,
      adaptiveActive: out.adaptiveActive,
      fGripStateN: out.fGripStateN,
      fExtW,
      mExtO,
      biasRO,
      wObjDes: [
        out.wObjDes[0],
        out.wObjDes[1],
        out.wObjDes[2],
        out.wObjDes[3],
        out.wObjDes[4],
        out.wObjDes[5],
      ],
    });

    if (Math.max(slipDisp[0], slipDisp[1]) >= p.maxSlipM) {
      dropped = true;
      dropReason = 'slip_exceeded';
      break;
    }
    if (posW[2] < posDesW[2] - config.dropZMarginM || posW[2] <= 0.0) {
      dropped = true;
      dropReason = 'object_dropped';
      break;
    }
  }

  return {
    case: config.name,
    mode: c.mode,
    adaptiveSqueeze: c.adaptiveSqueeze,
    ticks: ticksRun,
    dropped,
    dropReason,
    slipViolated: slipTicks > 0,
    slipTicks,
    maxSlipDispM: Math.max(slipDisp[0], slipDisp[1]),
    separated: separatedTicks > 0,
    separatedTicks,
    overlimit: overlimitTicks > 0,
    overlimitTicks,
    clampTicks,
    adaptiveTicks,
    maxNormalForceN: maxNormal,
    minNormalForceN: minNormal,
    maxInternalForceN: maxInternal,
    maxFrictionUtil: maxFricUtil,
    maxPosErrM: maxPosErr,
    finalPosErrM: finalPosErr,
    maxNullspaceRes: maxNullRes,
    trajectory,
  };
}

// ============================================================================
// run_sandbox.py — duality & scaling invariance + 17-row scenario matrix
// ============================================================================

export interface DualityRow {
  readonly weighting: 'unweighted_I' | 'char_length_W';
  readonly rightInvFrobErr: number;
  readonly nullspaceResNorm: number;
  readonly wOrthogonalityErr: number;
  readonly powerConservationErr: number;
  readonly mVsMmMotionMaxDiff: number;
  readonly mVsMmInternalMaxDiff: number;
  readonly unitInvariant: boolean;
}

export interface DualityReport {
  readonly rows: readonly [DualityRow, DualityRow];
  readonly projectorIdempotenceErr: number;
  readonly pureMzForceShare: number;
  readonly pureMzWristShare: number;
}

export function runDualityAndScaling(charLengthM = 0.2): DualityReport {
  const rLM: Vec3 = [-0.2, 0.0, 0.0];
  const rRM: Vec3 = [0.2, 0.0, 0.0];
  const lCM = charLengthM;
  const wObjM = [10.0, -5.0, 19.62, 0.5, -1.0, 2.0];
  const vObjM = [0.25, -0.1, 0.4, 0.3, -0.5, 0.2];
  const etaM = buildInternalSqueezeEta(35.0);
  etaM[3] = 1.2;
  etaM[5] = 0.8;
  etaM[9] = -0.7;
  etaM[11] = 0.8;

  const scale = 1000.0;
  const rLMm: Vec3 = [rLM[0] * scale, rLM[1] * scale, rLM[2] * scale];
  const rRMm: Vec3 = [rRM[0] * scale, rRM[1] * scale, rRM[2] * scale];
  const lCMm = lCM * scale;
  const wObjMm = [
    ...wObjM.slice(0, 3),
    ...wObjM.slice(3, 6).map(x => x * scale),
  ];
  const etaMm = [
    ...etaM.slice(0, 3),
    ...etaM.slice(3, 6).map(x => x * scale),
    ...etaM.slice(6, 9),
    ...etaM.slice(9, 12).map(x => x * scale),
  ];

  const convertWrench12MmToM = (fMm: readonly number[]): Vec => [
    ...fMm.slice(0, 3),
    ...fMm.slice(3, 6).map(x => x / scale),
    ...fMm.slice(6, 9),
    ...fMm.slice(9, 12).map(x => x / scale),
  ];

  const evalChoice = (weighted: boolean): DualityRow => {
    const gM = buildGraspMatrix(rLM, rRM);
    const wM = buildWeightMatrix(weighted ? lCM : null);
    const gpM = weightedRightPseudoinverse(gM, wM);
    const [fTotM, fMotM, fIntM] = decomposeWrench(wObjM, etaM, gM, gpM);

    const gMm = buildGraspMatrix(rLMm, rRMm);
    const wMm = buildWeightMatrix(weighted ? lCMm : null);
    const gpMm = weightedRightPseudoinverse(gMm, wMm);
    const [, fMotMm, fIntMm] = decomposeWrench(wObjMm, etaMm, gMm, gpMm);

    const fMotMmToM = convertWrench12MmToM(fMotMm);
    const fIntMmToM = convertWrench12MmToM(fIntMm);

    const prod = matMul(gM, gpM);
    const rightInvErr = frobNorm(
      prod.map((row, i) => row.map((val, j) => val - (i === j ? 1.0 : 0.0))),
    );
    const nullRes = norm2(matVec(gM, fIntM));
    const wOrtho = Math.abs(dot(fMotM, matVec(wM, fIntM)));
    const powerErr = powerConservationError(gM, fTotM, vObjM);
    let scaleMotDiff = 0.0;
    let scaleIntDiff = 0.0;
    for (let i = 0; i < 12; i++) {
      scaleMotDiff = Math.max(scaleMotDiff, Math.abs(fMotM[i] - fMotMmToM[i]));
      scaleIntDiff = Math.max(scaleIntDiff, Math.abs(fIntM[i] - fIntMmToM[i]));
    }

    return {
      weighting: weighted ? 'char_length_W' : 'unweighted_I',
      rightInvFrobErr: rightInvErr,
      nullspaceResNorm: nullRes,
      wOrthogonalityErr: wOrtho,
      powerConservationErr: powerErr,
      mVsMmMotionMaxDiff: scaleMotDiff,
      mVsMmInternalMaxDiff: scaleIntDiff,
      unitInvariant: scaleMotDiff < 1e-12 && scaleIntDiff < 1e-12,
    };
  };

  const gM = buildGraspMatrix(rLM, rRM);
  const wM = buildWeightMatrix(lCM);
  const gpM = weightedRightPseudoinverse(gM, wM);
  const fTorque = matVec(gpM, [0.0, 0.0, 0.0, 0.0, 0.0, 1.0]);
  const forceMomentShare = lCM * (fTorque[7] - fTorque[1]);
  const wristTorqueShare = fTorque[5] + fTorque[11];

  const projM = nullspaceProjector(gM, gpM);
  const proj2 = matMul(projM, projM);
  const idemErr = frobNorm(
    proj2.map((row, i) => row.map((val, j) => val - projM[i][j])),
  );

  return {
    rows: [evalChoice(false), evalChoice(true)],
    projectorIdempotenceErr: idemErr,
    pureMzForceShare: forceMomentShare,
    pureMzWristShare: wristTorqueShare,
  };
}

export function buildMatrixConfigs(): SimulationConfig[] {
  const p = DEFAULT_PARAMS;
  const configs: SimulationConfig[] = [];

  for (const mode of ALL_MODES) {
    configs.push(
      createBaseSimConfig({
        name: 'nominal',
        params: p,
        controller: {...DEFAULT_CONTROLLER_CONFIG, mode, fGripDesN: 35.0},
      }),
    );
  }
  for (const mode of ALL_MODES) {
    configs.push(
      createBaseSimConfig({
        name: 'slip_low_grip',
        params: p,
        controller: {
          ...DEFAULT_CONTROLLER_CONFIG,
          mode,
          fGripDesN: 12.0,
          adaptiveSqueeze: false,
        },
      }),
    );
  }
  configs.push(
    createBaseSimConfig({
      name: 'slip_rescue',
      params: p,
      controller: {
        ...DEFAULT_CONTROLLER_CONFIG,
        mode: 'impedance_protected',
        fGripDesN: 12.0,
        adaptiveSqueeze: true,
      },
    }),
  );
  for (const mode of ALL_MODES) {
    configs.push(
      createBaseSimConfig({
        name: 'overlimit_cmd_95n',
        params: p,
        controller: {...DEFAULT_CONTROLLER_CONFIG, mode, fGripDesN: 95.0},
      }),
    );
  }
  for (const mode of ALL_MODES) {
    configs.push(
      createBaseSimConfig({
        name: 'overlimit_bias_2mm',
        params: p,
        controller: {...DEFAULT_CONTROLLER_CONFIG, mode, fGripDesN: 35.0},
        biases: [{tStart: 0.0, tEnd: 2.5, offsetO: [-0.002, 0.0, 0.0]}],
      }),
    );
  }
  configs.push(
    createBaseSimConfig({
      name: 'tensile_separation',
      params: p,
      controller: {
        ...DEFAULT_CONTROLLER_CONFIG,
        mode: 'rigid_independent',
        fGripDesN: 0.0,
      },
      biases: [{tStart: 0.0, tEnd: 2.5, offsetO: [0.002, 0.0, 0.0]}],
    }),
  );
  const dist: readonly DisturbanceEvent[] = [
    {
      tStart: 0.5,
      tEnd: 0.8,
      forceW: [0.0, 10.0, -6.0],
      torqueO: [0.0, 0.8, 0.0],
    },
  ];
  const bias: readonly BiasEvent[] = [
    {tStart: 0.5, tEnd: 2.5, offsetO: [-0.002, 0.002, -0.001]},
  ];
  for (const mode of ALL_MODES) {
    configs.push(
      createBaseSimConfig({
        name: 'disturbance_recovery',
        params: p,
        controller: {...DEFAULT_CONTROLLER_CONFIG, mode, fGripDesN: 35.0},
        disturbances: dist,
        biases: bias,
      }),
    );
  }
  return configs;
}

// ============================================================================
// Interactive UI configuration helpers
// ============================================================================

export interface PlaygroundConfig {
  readonly preset: ScenarioPresetId;
  readonly mode: ControlMode;
  readonly adaptiveSqueeze: boolean;
  readonly fGripDesN: number;
  readonly fIntMaxN: number;
  readonly muStatic: number;
  readonly biasXMm: number;
  readonly biasYMm: number;
  readonly biasZMm: number;
  readonly biasStartS: number;
  readonly biasEndS: number;
  readonly distForceXN: number;
  readonly distForceYN: number;
  readonly distForceZN: number;
  readonly distTorqueXNm: number;
  readonly distTorqueYNm: number;
  readonly distTorqueZNm: number;
  readonly distStartS: number;
  readonly distEndS: number;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function createPresetConfig(preset: ScenarioPresetId): PlaygroundConfig {
  const base: PlaygroundConfig = {
    preset,
    mode: 'impedance_protected',
    adaptiveSqueeze: false,
    fGripDesN: 35.0,
    fIntMaxN: 60.0,
    muStatic: 0.5,
    biasXMm: 0.0,
    biasYMm: 0.0,
    biasZMm: 0.0,
    biasStartS: 0.0,
    biasEndS: 2.5,
    distForceXN: 0.0,
    distForceYN: 0.0,
    distForceZN: 0.0,
    distTorqueXNm: 0.0,
    distTorqueYNm: 0.0,
    distTorqueZNm: 0.0,
    distStartS: 0.5,
    distEndS: 0.8,
  };

  switch (preset) {
    case 'nominal':
      return base;
    case 'slip_low_grip':
      return {...base, fGripDesN: 12.0, adaptiveSqueeze: false};
    case 'slip_rescue':
      return {...base, fGripDesN: 12.0, adaptiveSqueeze: true};
    case 'overlimit_cmd_95n':
      return {...base, fGripDesN: 95.0};
    case 'overlimit_bias_2mm':
      return {
        ...base,
        mode: 'rigid_independent',
        fGripDesN: 35.0,
        biasXMm: -2.0,
        biasStartS: 0.0,
        biasEndS: 2.5,
      };
    case 'tensile_separation':
      return {
        ...base,
        mode: 'rigid_independent',
        fGripDesN: 0.0,
        biasXMm: 2.0,
        biasStartS: 0.0,
        biasEndS: 2.5,
      };
    case 'disturbance_recovery':
      return {
        ...base,
        mode: 'impedance_protected',
        fGripDesN: 35.0,
        biasXMm: -2.0,
        biasYMm: 2.0,
        biasZMm: -1.0,
        biasStartS: 0.5,
        biasEndS: 2.5,
        distForceXN: 0.0,
        distForceYN: 10.0,
        distForceZN: -6.0,
        distTorqueXNm: 0.0,
        distTorqueYNm: 0.8,
        distTorqueZNm: 0.0,
        distStartS: 0.5,
        distEndS: 0.8,
      };
  }
}

export function buildSimConfigFromPlayground(
  cfg: PlaygroundConfig,
): SimulationConfig {
  const hasBias =
    Math.abs(cfg.biasXMm) > 1e-9 ||
    Math.abs(cfg.biasYMm) > 1e-9 ||
    Math.abs(cfg.biasZMm) > 1e-9;
  const hasDist =
    Math.abs(cfg.distForceXN) > 1e-9 ||
    Math.abs(cfg.distForceYN) > 1e-9 ||
    Math.abs(cfg.distForceZN) > 1e-9 ||
    Math.abs(cfg.distTorqueXNm) > 1e-9 ||
    Math.abs(cfg.distTorqueYNm) > 1e-9 ||
    Math.abs(cfg.distTorqueZNm) > 1e-9;

  return createBaseSimConfig({
    name: cfg.preset,
    params: {
      ...DEFAULT_PARAMS,
      muStatic: cfg.muStatic,
      fIntMaxN: cfg.fIntMaxN,
    },
    controller: {
      ...DEFAULT_CONTROLLER_CONFIG,
      mode: cfg.mode,
      fGripDesN: cfg.fGripDesN,
      adaptiveSqueeze: cfg.adaptiveSqueeze,
    },
    biases: hasBias
      ? [
          {
            tStart: cfg.biasStartS,
            tEnd: cfg.biasEndS,
            offsetO: [
              cfg.biasXMm * 1e-3,
              cfg.biasYMm * 1e-3,
              cfg.biasZMm * 1e-3,
            ],
          },
        ]
      : [],
    disturbances: hasDist
      ? [
          {
            tStart: cfg.distStartS,
            tEnd: cfg.distEndS,
            forceW: [cfg.distForceXN, cfg.distForceYN, cfg.distForceZN],
            torqueO: [
              cfg.distTorqueXNm,
              cfg.distTorqueYNm,
              cfg.distTorqueZNm,
            ],
          },
        ]
      : [],
  });
}

export function runPlaygroundSimulation(
  cfg: PlaygroundConfig,
): SimulationResult {
  return runSimulation(buildSimConfigFromPlayground(cfg));
}
