/**
 * Pure TypeScript 1:1 mirror of codes/practices/robot-arm/cbf-safety-filter-sandbox/
 * (models.py, simulator.py, and run_sandbox.py).
 *
 * EDUCATIONAL DISCLAIMER
 * ----------------------
 * Zero external dependencies. Implements a minimal 2D point-mass velocity-level
 * Control Barrier Function Quadratic Program (CBF-QP) safety filter for teaching
 * intuition and deterministic verification:
 * - Continuous-time dynamics: x_dot = d + u, with box saturation u in U.
 * - Disk obstacle barriers:   h_i(x) = ||x - c_i||^2 - (R_i + m_i)^2 >= 0.
 * - Workspace box barriers:   four linear wall half-spaces inside [x_min, x_max] x [y_min, y_max].
 * - All obstacle geometries, margins, drift values, and actuator limits are
 *   explicitly labeled synthetic teaching parameters.
 * - CANNOT replace certified safety controllers, safety PLCs, hardware STO/SS1
 *   circuits, ISO 10218-1/2:2025 risk assessments, or full-dynamics high-DOF
 *   operational-space CBF controllers (such as OSCBF).
 */

export const TEACHING_DISCLAIMER =
  'Educational teaching sandbox only: 2D point-mass velocity-level CBF-QP filter. ' +
  'CANNOT replace certified safety controllers, hardware STO/SS1 circuits, ' +
  'ISO 10218-1/2:2025 risk assessment, or full-dynamics high-DOF OSCBF implementations.';

export const STATUS_SAFE_NOMINAL = 'SAFE_NOMINAL';
export const STATUS_SAFE_FILTERED = 'SAFE_FILTERED';
export const STATUS_FAIL_CLOSED_INVALID_INPUT = 'FAIL_CLOSED_INVALID_INPUT';
export const STATUS_FAIL_CLOSED_BARRIER_VIOLATED = 'FAIL_CLOSED_BARRIER_VIOLATED';
export const STATUS_FAIL_CLOSED_INFEASIBLE = 'FAIL_CLOSED_INFEASIBLE';
export const STATUS_FAIL_CLOSED_OUTPUT_INVALID = 'FAIL_CLOSED_OUTPUT_INVALID';
export const STATUS_FAIL_CLOSED_LATCHED = 'FAIL_CLOSED_LATCHED';

export type QpStatus =
  | typeof STATUS_SAFE_NOMINAL
  | typeof STATUS_SAFE_FILTERED
  | typeof STATUS_FAIL_CLOSED_INVALID_INPUT
  | typeof STATUS_FAIL_CLOSED_BARRIER_VIOLATED
  | typeof STATUS_FAIL_CLOSED_INFEASIBLE
  | typeof STATUS_FAIL_CLOSED_OUTPUT_INVALID;

export type SimStatus = QpStatus | typeof STATUS_FAIL_CLOSED_LATCHED;

export type Vec2 = readonly [number, number];

export const ZERO_CMD_2D: Vec2 = [0.0, 0.0];

export const EXPERIMENT_NAMES = [
  'unfiltered_collision',
  'single_cbf',
  'multi_obstacle_deadlock',
  'alpha_sweep',
  'infeasible_saturation',
] as const;

export type PresetId = (typeof EXPERIMENT_NAMES)[number];

export const PRESET_ORDER: readonly PresetId[] = EXPERIMENT_NAMES;

export interface InvalidAckSample {
  readonly label: string;
  readonly value: unknown;
}

export const INVALID_ACK_SAMPLES: readonly InvalidAckSample[] = [
  {label: 'false', value: false},
  {label: '0', value: 0},
  {label: '1', value: 1},
  {label: '"true"', value: 'true'},
  {label: '"false"', value: 'false'},
  {label: 'null', value: null},
  {label: '[true]', value: [true]},
];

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

/** Validate that value is a length-2 real finite numeric array (excluding strings/booleans/objects). */
export function requireVec2(value: unknown, name: string): Vec2 {
  if (!Array.isArray(value) || value.length !== 2) {
    const actual = Array.isArray(value) ? value.length : typeof value;
    throw new Error(`${name} must have length 2, got ${String(actual)}`);
  }
  const x = requireFiniteNumber(value[0], `${name}[0]`);
  const y = requireFiniteNumber(value[1], `${name}[1]`);
  return [x, y];
}

/** Return validated finite 2D control tuple, or null if length/type/finiteness fails. */
export function validateControlOutput(value: unknown, expectedDim = 2): Vec2 | null {
  if (expectedDim !== 2) {
    return null;
  }
  try {
    return requireVec2(value, 'u_safe');
  } catch {
    return null;
  }
}

export function dot2(a: Vec2, b: Vec2): number {
  return a[0] * b[0] + a[1] * b[1];
}

export function norm2(v: Vec2): number {
  return Math.hypot(v[0], v[1]);
}

export function squaredDist2(a: Vec2, b: Vec2): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  return dx * dx + dy * dy;
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareStringTuples(a: readonly string[], b: readonly string[]): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const c = compareStrings(a[i], b[i]);
    if (c !== 0) return c;
  }
  return a.length - b.length;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

// ============================================================================
// models.py 1:1 mirror
// ============================================================================

/** Circular disk obstacle represented by h_i(x) = ||x - c_i||^2 - (R_i + m_i)^2. */
export class CircleObstacle {
  readonly name: string;
  readonly center: Vec2;
  readonly radiusM: number;
  readonly marginM: number;

  constructor(name: string, center: Vec2, radiusM: number, marginM = 0.0) {
    if (typeof name !== 'string' || !name.trim()) {
      throw new Error('obstacle name must be a non-empty string');
    }
    this.name = name.trim();
    this.center = requireVec2(center, `${this.name}.center`);
    this.radiusM = requireFiniteNumber(radiusM, `${this.name}.radius_m`, {strictMin: 0.0});
    this.marginM = requireFiniteNumber(marginM, `${this.name}.margin_m`, {minValue: 0.0});
  }

  get effectiveRadiusM(): number {
    return this.radiusM + this.marginM;
  }

  barrier(x: Vec2): number {
    const [px, py] = requireVec2(x, 'x');
    const dx = px - this.center[0];
    const dy = py - this.center[1];
    const rEff = this.effectiveRadiusM;
    return dx * dx + dy * dy - rEff * rEff;
  }

  gradient(x: Vec2): Vec2 {
    const [px, py] = requireVec2(x, 'x');
    return [2.0 * (px - this.center[0]), 2.0 * (py - this.center[1])];
  }
}

export interface WallBarrier {
  readonly name: string;
  readonly hValue: number;
  readonly grad: Vec2;
}

/** Axis-aligned safe workspace box [x_min, x_max] x [y_min, y_max]. */
export class WorkspaceBox2D {
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;

  constructor(xMin = -0.5, xMax = 2.0, yMin = -1.0, yMax = 1.0) {
    const xmin = requireFiniteNumber(xMin, 'x_min');
    const xmax = requireFiniteNumber(xMax, 'x_max');
    const ymin = requireFiniteNumber(yMin, 'y_min');
    const ymax = requireFiniteNumber(yMax, 'y_max');
    if (!(xmin < xmax)) {
      throw new Error(`x_min (${xmin}) must be < x_max (${xmax})`);
    }
    if (!(ymin < ymax)) {
      throw new Error(`y_min (${ymin}) must be < y_max (${ymax})`);
    }
    this.xMin = xmin;
    this.xMax = xmax;
    this.yMin = ymin;
    this.yMax = ymax;
  }

  barriersAndGradients(x: Vec2): WallBarrier[] {
    const [px, py] = requireVec2(x, 'x');
    return [
      {name: 'box_x_min', hValue: px - this.xMin, grad: [1.0, 0.0]},
      {name: 'box_x_max', hValue: this.xMax - px, grad: [-1.0, 0.0]},
      {name: 'box_y_min', hValue: py - this.yMin, grad: [0.0, 1.0]},
      {name: 'box_y_max', hValue: this.yMax - py, grad: [0.0, -1.0]},
    ];
  }
}

/** Linear half-space constraint a^T u >= b in 2D control space. */
export class LinearConstraint2D {
  readonly name: string;
  readonly a: Vec2;
  readonly b: number;
  readonly kind: string;
  readonly hValue: number | null;

  constructor(name: string, a: Vec2, b: number, kind = 'cbf', hValue: number | null = null) {
    if (typeof name !== 'string' || !name.trim()) {
      throw new Error('constraint name must be a non-empty string');
    }
    this.name = name.trim();
    this.a = requireVec2(a, `${this.name}.a`);
    this.b = requireFiniteNumber(b, `${this.name}.b`);
    this.kind = kind;
    this.hValue = hValue === null ? null : requireFiniteNumber(hValue, `${this.name}.h_value`);
  }
}

/** Box actuator velocity limits [u_min_x, u_max_x] x [u_min_y, u_max_y]. */
export class ActuatorBox2D {
  readonly uMinX: number;
  readonly uMaxX: number;
  readonly uMinY: number;
  readonly uMaxY: number;

  constructor(uMinX = -1.0, uMaxX = 1.0, uMinY = -1.0, uMaxY = 1.0) {
    const uxLo = requireFiniteNumber(uMinX, 'u_min_x');
    const uxHi = requireFiniteNumber(uMaxX, 'u_max_x');
    const uyLo = requireFiniteNumber(uMinY, 'u_min_y');
    const uyHi = requireFiniteNumber(uMaxY, 'u_max_y');
    if (!(uxLo <= uxHi)) {
      throw new Error(`u_min_x (${uxLo}) must be <= u_max_x (${uxHi})`);
    }
    if (!(uyLo <= uyHi)) {
      throw new Error(`u_min_y (${uyLo}) must be <= u_max_y (${uyHi})`);
    }
    this.uMinX = uxLo;
    this.uMaxX = uxHi;
    this.uMinY = uyLo;
    this.uMaxY = uyHi;
  }

  static symmetric(uMax: number): ActuatorBox2D {
    const lim = requireFiniteNumber(uMax, 'u_max', {strictMin: 0.0});
    return new ActuatorBox2D(-lim, lim, -lim, lim);
  }

  clip(u: Vec2): Vec2 {
    const [ux, uy] = requireVec2(u, 'u');
    return [
      Math.min(Math.max(ux, this.uMinX), this.uMaxX),
      Math.min(Math.max(uy, this.uMinY), this.uMaxY),
    ];
  }

  asConstraints(): LinearConstraint2D[] {
    return [
      new LinearConstraint2D('act_ux_min', [1.0, 0.0], this.uMinX, 'actuator'),
      new LinearConstraint2D('act_ux_max', [-1.0, 0.0], -this.uMaxX, 'actuator'),
      new LinearConstraint2D('act_uy_min', [0.0, 1.0], this.uMinY, 'actuator'),
      new LinearConstraint2D('act_uy_max', [0.0, -1.0], -this.uMaxY, 'actuator'),
    ];
  }
}

export interface QPResultDict {
  readonly status: string;
  readonly u_safe: [number, number];
  readonly u_nom: [number, number];
  readonly feasible: boolean;
  readonly safe_to_execute: boolean;
  readonly active_constraints: string[];
  readonly min_h: number | null;
  readonly min_constraint_margin: number | null;
  readonly objective_cost: number | null;
  readonly kkt_residual: number | null;
  readonly intervention_norm: number;
  readonly barrier_values: Record<string, number>;
  readonly reason: string;
}

export interface QPResult {
  readonly status: QpStatus;
  readonly uSafe: Vec2;
  readonly uNom: Vec2;
  readonly feasible: boolean;
  readonly safeToExecute: boolean;
  readonly activeConstraints: readonly string[];
  readonly minH: number | null;
  readonly minConstraintMargin: number | null;
  readonly objectiveCost: number | null;
  readonly kktResidual: number | null;
  readonly interventionNorm: number;
  readonly barrierValues: Readonly<Record<string, number>>;
  readonly reason: string;
}

export function qpResultToDict(res: QPResult): QPResultDict {
  return {
    status: res.status,
    u_safe: [res.uSafe[0], res.uSafe[1]],
    u_nom: [res.uNom[0], res.uNom[1]],
    feasible: res.feasible,
    safe_to_execute: res.safeToExecute,
    active_constraints: [...res.activeConstraints],
    min_h: res.minH,
    min_constraint_margin: res.minConstraintMargin,
    objective_cost: res.objectiveCost,
    kkt_residual: res.kktResidual,
    intervention_norm: res.interventionNorm,
    barrier_values: {...res.barrierValues},
    reason: res.reason,
  };
}

/** Build linear CBF constraints grad(h)^T u >= -alpha * h - grad(h)^T d. */
export function buildCbfConstraints(
  x: Vec2,
  obstacles: readonly CircleObstacle[],
  box: WorkspaceBox2D | null,
  alpha: number,
  drift: Vec2 = ZERO_CMD_2D,
): {readonly constraints: LinearConstraint2D[]; readonly barriers: Record<string, number>} {
  const pos = requireVec2(x, 'x');
  const dVec = requireVec2(drift, 'drift');
  const alp = requireFiniteNumber(alpha, 'alpha', {strictMin: 0.0});
  const constraints: LinearConstraint2D[] = [];
  const barriers: Record<string, number> = {};

  for (const obs of obstacles) {
    if (!(obs instanceof CircleObstacle)) {
      throw new Error(`Expected CircleObstacle, got ${typeof obs}`);
    }
    const hVal = obs.barrier(pos);
    const grad = obs.gradient(pos);
    const rhs = -alp * hVal - dot2(grad, dVec);
    barriers[obs.name] = hVal;
    constraints.push(new LinearConstraint2D(obs.name, grad, rhs, 'cbf_obstacle', hVal));
  }

  if (box !== null) {
    if (!(box instanceof WorkspaceBox2D)) {
      throw new Error(`Expected WorkspaceBox2D or null, got ${typeof box}`);
    }
    for (const wall of box.barriersAndGradients(pos)) {
      const rhs = -alp * wall.hValue - dot2(wall.grad, dVec);
      barriers[wall.name] = wall.hValue;
      constraints.push(new LinearConstraint2D(wall.name, wall.grad, rhs, 'cbf_box', wall.hValue));
    }
  }

  return {constraints, barriers};
}

/** Closed-form Euclidean projection of u_nom onto half-space {u in R^2 : a^T u >= b}. */
export function solveSingleCbfQp(
  uNom: Vec2,
  a: Vec2,
  b: number,
  zeroNormTol = 1e-15,
): Vec2 {
  const u = requireVec2(uNom, 'u_nom');
  const normal = requireVec2(a, 'a');
  const rhs = requireFiniteNumber(b, 'b');
  const tol = requireFiniteNumber(zeroNormTol, 'zero_norm_tol', {minValue: 0.0});

  const aNormSq = dot2(normal, normal);
  if (aNormSq <= tol * tol) {
    if (rhs <= tol) {
      return u;
    }
    throw new Error('Degenerate infeasible half-space constraint (||a|| == 0 and b > 0)');
  }

  const margin = dot2(normal, u) - rhs;
  if (margin >= 0.0) {
    return u;
  }

  const step = (-margin) / aNormSq;
  const out: Vec2 = [u[0] + step * normal[0], u[1] + step * normal[1]];
  const validated = validateControlOutput(out);
  if (validated === null) {
    throw new Error('Closed-form CBF projection produced non-finite output');
  }
  return validated;
}

function failClosedResult(
  status: QpStatus,
  uNom: Vec2,
  reason: string,
  barrierValues: Readonly<Record<string, number>> = {},
  minH: number | null = null,
): QPResult {
  const diff: Vec2 = [ZERO_CMD_2D[0] - uNom[0], ZERO_CMD_2D[1] - uNom[1]];
  return {
    status,
    uSafe: ZERO_CMD_2D,
    uNom,
    feasible: false,
    safeToExecute: false,
    activeConstraints: [],
    minH,
    minConstraintMargin: null,
    objectiveCost: null,
    kktResidual: null,
    interventionNorm: norm2(diff),
    barrierValues: {...barrierValues},
    reason,
  };
}

interface NormedConstraint {
  readonly name: string;
  readonly aHat: Vec2;
  readonly bHat: number;
  readonly kind: string;
}

function computeKktResidual(
  uCand: Vec2,
  uNom: Vec2,
  activeNormed: readonly NormedConstraint[],
  detTol: number,
): number {
  const grad: Vec2 = [uCand[0] - uNom[0], uCand[1] - uNom[1]];
  if (activeNormed.length === 0) {
    return norm2(grad);
  }
  if (activeNormed.length === 1) {
    const a1 = activeNormed[0].aHat;
    const lam1 = Math.max(0.0, dot2(grad, a1));
    return norm2([grad[0] - lam1 * a1[0], grad[1] - lam1 * a1[1]]);
  }
  const a1 = activeNormed[0].aHat;
  const a2 = activeNormed[1].aHat;
  const det = a1[0] * a2[1] - a1[1] * a2[0];
  if (Math.abs(det) <= detTol) {
    let best = norm2(grad);
    for (const item of activeNormed) {
      const ai = item.aHat;
      const lam = Math.max(0.0, dot2(grad, ai));
      const r = norm2([grad[0] - lam * ai[0], grad[1] - lam * ai[1]]);
      if (r < best) best = r;
    }
    return best;
  }
  const lam1 = (grad[0] * a2[1] - a2[0] * grad[1]) / det;
  const lam2 = (a1[0] * grad[1] - grad[0] * a1[1]) / det;
  const lam1Pos = Math.max(0.0, lam1);
  const lam2Pos = Math.max(0.0, lam2);
  const rx = grad[0] - lam1Pos * a1[0] - lam2Pos * a2[0];
  const ry = grad[1] - lam1Pos * a1[1] - lam2Pos * a2[1];
  return Math.hypot(rx, ry);
}

export interface MultiQpOptions {
  readonly feasTol?: number;
  readonly detTol?: number;
  readonly tieTol?: number;
  readonly activeTol?: number;
  readonly barrierValues?: Readonly<Record<string, number>> | null;
}

/**
 * Exact 2D active-set / vertex-enumeration QP solver for:
 *   min_u  0.5 * ||u - u_nom||^2   s.t.   a_i^T u >= b_i  for all i.
 */
export function solveMultiCbfQp(
  uNom: Vec2,
  constraints: readonly LinearConstraint2D[],
  options: MultiQpOptions = {},
): QPResult {
  const barrierValues = options.barrierValues ?? {};
  let u0: Vec2;
  try {
    u0 = requireVec2(uNom, 'u_nom');
  } catch (err) {
    return failClosedResult(
      STATUS_FAIL_CLOSED_INVALID_INPUT,
      ZERO_CMD_2D,
      `invalid_u_nom: ${errorMessage(err)}`,
      barrierValues,
    );
  }

  let fTol: number;
  let dTol: number;
  let tTol: number;
  let aTol: number;
  try {
    fTol = requireFiniteNumber(options.feasTol ?? 1e-9, 'feas_tol', {minValue: 0.0});
    dTol = requireFiniteNumber(options.detTol ?? 1e-12, 'det_tol', {strictMin: 0.0});
    tTol = requireFiniteNumber(options.tieTol ?? 1e-12, 'tie_tol', {minValue: 0.0});
    aTol = requireFiniteNumber(options.activeTol ?? 1e-8, 'active_tol', {minValue: 0.0});
  } catch (err) {
    return failClosedResult(
      STATUS_FAIL_CLOSED_INVALID_INPUT,
      u0,
      `invalid_solver_tolerance: ${errorMessage(err)}`,
      barrierValues,
    );
  }

  let minH: number | null = null;
  const barrierEntries = Object.values(barrierValues);
  if (barrierEntries.length > 0) {
    if (barrierEntries.some(v => !Number.isFinite(v))) {
      return failClosedResult(
        STATUS_FAIL_CLOSED_INVALID_INPUT,
        u0,
        'non_finite_barrier_value',
        barrierValues,
      );
    }
    minH = Math.min(...barrierEntries);
  }

  const normed: NormedConstraint[] = [];
  try {
    for (const con of constraints) {
      if (!(con instanceof LinearConstraint2D)) {
        throw new Error(`Expected LinearConstraint2D, got ${typeof con}`);
      }
      const aVec = requireVec2(con.a, `${con.name}.a`);
      const bVal = requireFiniteNumber(con.b, `${con.name}.b`);
      const nrm = norm2(aVec);
      if (nrm <= 1e-15) {
        if (bVal > fTol) {
          return failClosedResult(
            STATUS_FAIL_CLOSED_INFEASIBLE,
            u0,
            `degenerate_infeasible_constraint:${con.name}`,
            barrierValues,
            minH,
          );
        }
        continue;
      }
      normed.push({
        name: con.name,
        aHat: [aVec[0] / nrm, aVec[1] / nrm],
        bHat: bVal / nrm,
        kind: con.kind,
      });
    }
  } catch (err) {
    return failClosedResult(
      STATUS_FAIL_CLOSED_INVALID_INPUT,
      u0,
      `invalid_constraint: ${errorMessage(err)}`,
      barrierValues,
      minH,
    );
  }

  const isFeasible = (cand: Vec2): {readonly ok: boolean; readonly minMargin: number} => {
    if (!Number.isFinite(cand[0]) || !Number.isFinite(cand[1])) {
      return {ok: false, minMargin: Number.NEGATIVE_INFINITY};
    }
    let minMargin = Number.POSITIVE_INFINITY;
    for (const item of normed) {
      const margin = dot2(item.aHat, cand) - item.bHat;
      if (margin < minMargin) minMargin = margin;
    }
    return {
      ok: minMargin >= -fTol,
      minMargin: normed.length === 0 ? 0.0 : minMargin,
    };
  };

  interface Candidate {
    readonly u: Vec2;
    readonly costSq: number;
    readonly minMargin: number;
    readonly seedIdx: readonly number[];
  }

  const candidates: Candidate[] = [];
  const f0 = isFeasible(u0);
  if (f0.ok) {
    candidates.push({u: u0, costSq: 0.0, minMargin: f0.minMargin, seedIdx: []});
  }

  const m = normed.length;
  if (!f0.ok) {
    for (let i = 0; i < m; i++) {
      const item = normed[i];
      const proj = solveSingleCbfQp(u0, item.aHat, item.bHat);
      const fi = isFeasible(proj);
      if (fi.ok) {
        candidates.push({
          u: proj,
          costSq: squaredDist2(proj, u0),
          minMargin: fi.minMargin,
          seedIdx: [i],
        });
      }
    }

    for (let i = 0; i < m; i++) {
      const a1 = normed[i].aHat;
      const b1 = normed[i].bHat;
      for (let j = i + 1; j < m; j++) {
        const a2 = normed[j].aHat;
        const b2 = normed[j].bHat;
        const det = a1[0] * a2[1] - a1[1] * a2[0];
        if (Math.abs(det) <= dTol) continue;
        const ux = (b1 * a2[1] - a1[1] * b2) / det;
        const uy = (a1[0] * b2 - b1 * a2[0]) / det;
        const cand: Vec2 = [ux, uy];
        const fij = isFeasible(cand);
        if (fij.ok) {
          candidates.push({
            u: cand,
            costSq: squaredDist2(cand, u0),
            minMargin: fij.minMargin,
            seedIdx: [i, j],
          });
        }
      }
    }
  }

  if (candidates.length === 0) {
    return failClosedResult(
      STATUS_FAIL_CLOSED_INFEASIBLE,
      u0,
      'empty_feasible_set',
      barrierValues,
      minH,
    );
  }

  let bestObjSq = Number.POSITIVE_INFINITY;
  for (const c of candidates) {
    if (c.costSq < bestObjSq) bestObjSq = c.costSq;
  }
  const tied = candidates.filter(c => c.costSq <= bestObjSq + tTol);

  const compareTie = (a: Candidate, b: Candidate): number => {
    const bucketA = Math.abs(a.costSq - bestObjSq) <= 1e-15 ? 0.0 : a.costSq;
    const bucketB = Math.abs(b.costSq - bestObjSq) <= 1e-15 ? 0.0 : b.costSq;
    if (bucketA !== bucketB) return bucketA - bucketB;
    if (a.seedIdx.length !== b.seedIdx.length) return a.seedIdx.length - b.seedIdx.length;
    const namesA = a.seedIdx.map(idx => normed[idx].name).sort(compareStrings);
    const namesB = b.seedIdx.map(idx => normed[idx].name).sort(compareStrings);
    const cmpNames = compareStringTuples(namesA, namesB);
    if (cmpNames !== 0) return cmpNames;
    if (a.u[0] !== b.u[0]) return a.u[0] - b.u[0];
    return a.u[1] - b.u[1];
  };

  let best = tied[0];
  for (let i = 1; i < tied.length; i++) {
    if (compareTie(tied[i], best) < 0) best = tied[i];
  }

  const validated = validateControlOutput(best.u);
  if (validated === null) {
    return failClosedResult(
      STATUS_FAIL_CLOSED_OUTPUT_INVALID,
      u0,
      'non_finite_or_invalid_output',
      barrierValues,
      minH,
    );
  }

  const activeNames = normed
    .filter(item => dot2(item.aHat, validated) - item.bHat <= aTol)
    .map(item => item.name)
    .sort(compareStrings);
  const seedNormed = best.seedIdx.map(idx => normed[idx]);
  const kktRes = computeKktResidual(validated, u0, seedNormed, dTol);
  const intervention = Math.sqrt(best.costSq);
  const status: QpStatus =
    best.seedIdx.length === 0 && intervention <= 1e-12
      ? STATUS_SAFE_NOMINAL
      : STATUS_SAFE_FILTERED;

  return {
    status,
    uSafe: validated,
    uNom: u0,
    feasible: true,
    safeToExecute: true,
    activeConstraints: activeNames,
    minH,
    minConstraintMargin: best.minMargin,
    objectiveCost: 0.5 * best.costSq,
    kktResidual: kktRes,
    interventionNorm: intervention,
    barrierValues: {...barrierValues},
    reason: 'ok',
  };
}

export interface FilterCbfOptions {
  readonly feasTol?: number;
  readonly detTol?: number;
  readonly hTol?: number;
}

/** High-level fail-closed 2D CBF-QP safety filter. */
export function filterCbfQp(
  x: Vec2,
  uNom: Vec2,
  obstacles: readonly CircleObstacle[],
  box: WorkspaceBox2D | null,
  actuator: ActuatorBox2D,
  alpha: number,
  drift: Vec2 = ZERO_CMD_2D,
  options: FilterCbfOptions = {},
): QPResult {
  let u0: Vec2;
  try {
    u0 = requireVec2(uNom, 'u_nom');
  } catch (err) {
    return failClosedResult(
      STATUS_FAIL_CLOSED_INVALID_INPUT,
      ZERO_CMD_2D,
      `invalid_u_nom: ${errorMessage(err)}`,
    );
  }

  let cbfConstraints: LinearConstraint2D[];
  let actConstraints: LinearConstraint2D[];
  let barriers: Record<string, number>;
  let hTolerance: number;
  try {
    const pos = requireVec2(x, 'x');
    const dVec = requireVec2(drift, 'drift');
    const alp = requireFiniteNumber(alpha, 'alpha', {strictMin: 0.0});
    hTolerance = requireFiniteNumber(options.hTol ?? 0.0, 'h_tol', {minValue: 0.0});
    if (!(actuator instanceof ActuatorBox2D)) {
      throw new Error(`Expected ActuatorBox2D, got ${typeof actuator}`);
    }
    const built = buildCbfConstraints(pos, obstacles, box, alp, dVec);
    cbfConstraints = built.constraints;
    barriers = built.barriers;
    actConstraints = actuator.asConstraints();
  } catch (err) {
    return failClosedResult(
      STATUS_FAIL_CLOSED_INVALID_INPUT,
      u0,
      `invalid_input: ${errorMessage(err)}`,
    );
  }

  const barrierKeys = Object.keys(barriers);
  const minH = barrierKeys.length === 0 ? null : Math.min(...barrierKeys.map(k => barriers[k]));
  if (barrierKeys.length > 0) {
    const violated = barrierKeys.filter(k => barriers[k] < -hTolerance).sort(compareStrings);
    if (violated.length > 0) {
      return failClosedResult(
        STATUS_FAIL_CLOSED_BARRIER_VIOLATED,
        u0,
        `initial_barrier_violated:${violated.join(',')}`,
        barriers,
        minH,
      );
    }
  }

  const res = solveMultiCbfQp(u0, [...cbfConstraints, ...actConstraints], {
    feasTol: options.feasTol,
    detTol: options.detTol,
    barrierValues: barriers,
  });
  const validated = validateControlOutput(res.uSafe);
  if (validated === null) {
    return failClosedResult(
      STATUS_FAIL_CLOSED_OUTPUT_INVALID,
      u0,
      'invalid_control_output',
      barriers,
      minH,
    );
  }
  return res;
}

// ============================================================================
// simulator.py 1:1 mirror
// ============================================================================

export interface CBFSimConfig {
  readonly dtS: number;
  readonly kpGain: number;
  readonly alpha: number;
  readonly goal: Vec2;
  readonly obstacles: readonly CircleObstacle[];
  readonly box: WorkspaceBox2D;
  readonly actuator: ActuatorBox2D;
  readonly drift: Vec2;
  readonly cbfEnabled: boolean;
  readonly goalTolM: number;
  readonly deadlockWindowTicks: number;
  readonly deadlockSpeedTol: number;
  readonly deadlockMinNomSpeed: number;
  readonly haltOnFailClosed: boolean;
}

export function createSimConfig(input: Partial<CBFSimConfig> = {}): CBFSimConfig {
  const dtS = requireFiniteNumber(input.dtS ?? 0.01, 'dt_s', {strictMin: 0.0});
  const kpGain = requireFiniteNumber(input.kpGain ?? 1.5, 'kp_gain', {minValue: 0.0});
  const alpha = requireFiniteNumber(input.alpha ?? 2.0, 'alpha', {strictMin: 0.0});
  const goal = requireVec2(input.goal ?? [1.6, 0.0], 'goal');
  const drift = requireVec2(input.drift ?? ZERO_CMD_2D, 'drift');
  const goalTolM = requireFiniteNumber(input.goalTolM ?? 0.05, 'goal_tol_m', {strictMin: 0.0});
  const deadlockWindowTicks = input.deadlockWindowTicks ?? 25;
  if (
    typeof deadlockWindowTicks !== 'number' ||
    !Number.isInteger(deadlockWindowTicks) ||
    deadlockWindowTicks < 1
  ) {
    throw new Error('deadlock_window_ticks must be an int >= 1');
  }
  const deadlockSpeedTol = requireFiniteNumber(
    input.deadlockSpeedTol ?? 1e-3,
    'deadlock_speed_tol',
    {minValue: 0.0},
  );
  const deadlockMinNomSpeed = requireFiniteNumber(
    input.deadlockMinNomSpeed ?? 0.05,
    'deadlock_min_nom_speed',
    {minValue: 0.0},
  );
  const cbfEnabled = input.cbfEnabled ?? true;
  if (typeof cbfEnabled !== 'boolean') {
    throw new Error('cbf_enabled must be a bool');
  }
  const haltOnFailClosed = input.haltOnFailClosed ?? true;
  if (typeof haltOnFailClosed !== 'boolean') {
    throw new Error('halt_on_fail_closed must be a bool');
  }
  return {
    dtS,
    kpGain,
    alpha,
    goal,
    obstacles: [...(input.obstacles ?? [])],
    box: input.box ?? new WorkspaceBox2D(),
    actuator: input.actuator ?? ActuatorBox2D.symmetric(1.0),
    drift,
    cbfEnabled,
    goalTolM,
    deadlockWindowTicks,
    deadlockSpeedTol,
    deadlockMinNomSpeed,
    haltOnFailClosed,
  };
}

export interface SimTick {
  readonly tick: number;
  readonly tS: number;
  readonly x: Vec2;
  readonly uNom: Vec2;
  readonly uCmd: Vec2;
  readonly drift: Vec2;
  readonly status: SimStatus;
  readonly feasible: boolean;
  readonly safeToExecute: boolean;
  readonly failClosedLatched: boolean;
  readonly activeConstraints: readonly string[];
  readonly minH: number | null;
  readonly minObsH: number | null;
  readonly minObsClearanceM: number | null;
  readonly goalDistM: number;
  readonly interventionNorm: number;
  readonly deadlockActive: boolean;
  readonly deadlockReason: string;
  readonly barrierValues: Readonly<Record<string, number>>;
  readonly reason: string;
  /** Extra diagnostic exposed for browser inspector (excluded from toDict parity comparison). */
  readonly kktResidual: number | null;
}

export interface SimSummaryDict {
  readonly scenario: string;
  readonly cbf_enabled: boolean;
  readonly alpha: number;
  readonly dt_s: number;
  readonly alpha_dt: number;
  readonly euler_box_condition_ok: boolean;
  readonly ticks: number;
  readonly duration_s: number;
  readonly start: [number, number];
  readonly goal: [number, number];
  readonly final_x: [number, number];
  readonly final_goal_dist_m: number;
  readonly goal_reached: boolean;
  readonly goal_reached_tick: number | null;
  readonly min_h: number | null;
  readonly min_obs_h: number | null;
  readonly min_obs_clearance_m: number | null;
  readonly collision_occurred: boolean;
  readonly intervention_ticks: number;
  readonly first_intervention_tick: number | null;
  readonly first_intervention_h: number | null;
  readonly first_intervention_obs_clearance_m: number | null;
  readonly max_intervention_norm: number;
  readonly deadlock_detected: boolean;
  readonly deadlock_first_tick: number | null;
  readonly deadlock_reason: string;
  readonly fail_closed_count: number;
  readonly fail_closed_latched: boolean;
  readonly fail_closed_first_tick: number | null;
  readonly fail_closed_reason: string;
  readonly halted_on_fail_closed: boolean;
}

export interface SimSummary {
  readonly scenario: string;
  readonly cbfEnabled: boolean;
  readonly alpha: number;
  readonly dtS: number;
  readonly alphaDt: number;
  readonly eulerBoxConditionOk: boolean;
  readonly ticks: number;
  readonly durationS: number;
  readonly start: Vec2;
  readonly goal: Vec2;
  readonly finalX: Vec2;
  readonly finalGoalDistM: number;
  readonly goalReached: boolean;
  readonly goalReachedTick: number | null;
  readonly minH: number | null;
  readonly minObsH: number | null;
  readonly minObsClearanceM: number | null;
  readonly collisionOccurred: boolean;
  readonly interventionTicks: number;
  readonly firstInterventionTick: number | null;
  readonly firstInterventionH: number | null;
  readonly firstInterventionObsClearanceM: number | null;
  readonly maxInterventionNorm: number;
  readonly deadlockDetected: boolean;
  readonly deadlockFirstTick: number | null;
  readonly deadlockReason: string;
  readonly failClosedCount: number;
  readonly failClosedLatched: boolean;
  readonly failClosedFirstTick: number | null;
  readonly failClosedReason: string;
  readonly haltedOnFailClosed: boolean;
}

export function simSummaryToDict(s: SimSummary): SimSummaryDict {
  return {
    scenario: s.scenario,
    cbf_enabled: s.cbfEnabled,
    alpha: s.alpha,
    dt_s: s.dtS,
    alpha_dt: s.alphaDt,
    euler_box_condition_ok: s.eulerBoxConditionOk,
    ticks: s.ticks,
    duration_s: s.durationS,
    start: [s.start[0], s.start[1]],
    goal: [s.goal[0], s.goal[1]],
    final_x: [s.finalX[0], s.finalX[1]],
    final_goal_dist_m: s.finalGoalDistM,
    goal_reached: s.goalReached,
    goal_reached_tick: s.goalReachedTick,
    min_h: s.minH,
    min_obs_h: s.minObsH,
    min_obs_clearance_m: s.minObsClearanceM,
    collision_occurred: s.collisionOccurred,
    intervention_ticks: s.interventionTicks,
    first_intervention_tick: s.firstInterventionTick,
    first_intervention_h: s.firstInterventionH,
    first_intervention_obs_clearance_m: s.firstInterventionObsClearanceM,
    max_intervention_norm: s.maxInterventionNorm,
    deadlock_detected: s.deadlockDetected,
    deadlock_first_tick: s.deadlockFirstTick,
    deadlock_reason: s.deadlockReason,
    fail_closed_count: s.failClosedCount,
    fail_closed_latched: s.failClosedLatched,
    fail_closed_first_tick: s.failClosedFirstTick,
    fail_closed_reason: s.failClosedReason,
    halted_on_fail_closed: s.haltedOnFailClosed,
  };
}

function minObsMetrics(
  x: Vec2,
  obstacles: readonly CircleObstacle[],
): {readonly minObsH: number | null; readonly minObsClr: number | null} {
  if (obstacles.length === 0) {
    return {minObsH: null, minObsClr: null};
  }
  let minH = Number.POSITIVE_INFINITY;
  let minClr = Number.POSITIVE_INFINITY;
  for (const obs of obstacles) {
    const hVal = obs.barrier(x);
    const clr = norm2([x[0] - obs.center[0], x[1] - obs.center[1]]) - obs.effectiveRadiusM;
    if (hVal < minH) minH = hVal;
    if (clr < minClr) minClr = clr;
  }
  return {minObsH: minH, minObsClr: minClr};
}

/** Deterministic closed-loop 2D point-mass simulator with CBF-QP safety filtering. */
export class CBFPointMassSimulator {
  readonly config: CBFSimConfig;
  readonly start: Vec2;
  x: Vec2;
  tickIndex = 0;
  tS = 0.0;
  failClosedLatched = false;
  failClosedReason = '';
  failClosedFirstTick: number | null = null;
  haltedOnFailClosed = false;
  readonly history: SimTick[] = [];

  private stagnantStreak = 0;
  private deadlockDetected = false;
  private deadlockFirstTick: number | null = null;
  private deadlockReason = '';
  private goalReachedTick: number | null = null;

  constructor(config: CBFSimConfig, initialX: Vec2 = ZERO_CMD_2D) {
    this.config = config;
    this.start = requireVec2(initialX, 'initial_x');
    this.x = this.start;
  }

  nominalVelocity(): Vec2 {
    const cfg = this.config;
    return [
      cfg.kpGain * (cfg.goal[0] - this.x[0]),
      cfg.kpGain * (cfg.goal[1] - this.x[1]),
    ];
  }

  /** Clear fail-closed latch ONLY with strict `operatorAck === true` and safe state h >= 0. */
  resetFailClosed(operatorAck: unknown): boolean {
    if (operatorAck !== true) {
      return false;
    }
    const cfg = this.config;
    const {barriers} = buildCbfConstraints(this.x, cfg.obstacles, cfg.box, cfg.alpha, cfg.drift);
    const vals = Object.values(barriers);
    if (vals.length > 0 && Math.min(...vals) < 0.0) {
      return false;
    }
    this.failClosedLatched = false;
    this.failClosedReason = '';
    this.haltedOnFailClosed = false;
    return true;
  }

  step(uNomOverride: Vec2 | null = null): SimTick {
    const cfg = this.config;
    const uNom =
      uNomOverride === null ? this.nominalVelocity() : requireVec2(uNomOverride, 'u_nom_override');
    const goalDist = norm2([cfg.goal[0] - this.x[0], cfg.goal[1] - this.x[1]]);

    if (this.failClosedLatched) {
      const {barriers} = buildCbfConstraints(this.x, cfg.obstacles, cfg.box, cfg.alpha, cfg.drift);
      const vals = Object.values(barriers);
      const minH = vals.length > 0 ? Math.min(...vals) : null;
      const {minObsH, minObsClr} = minObsMetrics(this.x, cfg.obstacles);
      const rec: SimTick = {
        tick: this.tickIndex,
        tS: round6(this.tS),
        x: this.x,
        uNom,
        uCmd: ZERO_CMD_2D,
        drift: cfg.drift,
        status: STATUS_FAIL_CLOSED_LATCHED,
        feasible: false,
        safeToExecute: false,
        failClosedLatched: true,
        activeConstraints: [],
        minH,
        minObsH,
        minObsClearanceM: minObsClr,
        goalDistM: goalDist,
        interventionNorm: norm2(uNom),
        deadlockActive: false,
        deadlockReason: '',
        barrierValues: barriers,
        reason: this.failClosedReason || 'latched',
        kktResidual: null,
      };
      this.history.push(rec);
      this.tickIndex += 1;
      this.tS += cfg.dtS;
      return rec;
    }

    let uCmd: Vec2;
    let status: SimStatus;
    let feasible: boolean;
    let safeToExec: boolean;
    let active: readonly string[];
    let barriers: Readonly<Record<string, number>>;
    let minH: number | null;
    let intervention: number;
    let reason: string;
    let kktResidual: number | null;

    if (cfg.cbfEnabled) {
      const qp = filterCbfQp(
        this.x,
        uNom,
        cfg.obstacles,
        cfg.box,
        cfg.actuator,
        cfg.alpha,
        cfg.drift,
      );
      uCmd = qp.uSafe;
      status = qp.status;
      feasible = qp.feasible;
      safeToExec = qp.safeToExecute;
      active = qp.activeConstraints;
      barriers = qp.barrierValues;
      minH = qp.minH;
      intervention = qp.interventionNorm;
      reason = qp.reason;
      kktResidual = qp.kktResidual;
      if (!qp.safeToExecute) {
        this.failClosedLatched = true;
        this.failClosedReason = `${qp.status}:${qp.reason}`;
        if (this.failClosedFirstTick === null) {
          this.failClosedFirstTick = this.tickIndex;
        }
        if (cfg.haltOnFailClosed) {
          this.haltedOnFailClosed = true;
        }
      }
    } else {
      const built = buildCbfConstraints(this.x, cfg.obstacles, cfg.box, cfg.alpha, cfg.drift);
      barriers = built.barriers;
      const vals = Object.values(barriers);
      minH = vals.length > 0 ? Math.min(...vals) : null;
      uCmd = cfg.actuator.clip(uNom);
      const diffNorm = norm2([uCmd[0] - uNom[0], uCmd[1] - uNom[1]]);
      status = diffNorm <= 1e-12 ? STATUS_SAFE_NOMINAL : STATUS_SAFE_FILTERED;
      feasible = true;
      safeToExec = true;
      active = [];
      intervention = diffNorm;
      reason = 'unfiltered_actuator_clip_only';
      kktResidual = null;
    }

    const {minObsH, minObsClr} = minObsMetrics(this.x, cfg.obstacles);
    if (goalDist <= cfg.goalTolM && this.goalReachedTick === null) {
      this.goalReachedTick = this.tickIndex;
    }

    const obsNames = new Set(cfg.obstacles.map(o => o.name));
    const activeObs = active.filter(name => obsNames.has(name));
    let deadlockNow = false;
    let deadlockReason = '';
    if (
      cfg.cbfEnabled &&
      safeToExec &&
      goalDist > cfg.goalTolM &&
      norm2(uCmd) <= cfg.deadlockSpeedTol &&
      norm2(uNom) >= cfg.deadlockMinNomSpeed &&
      active.length >= 1
    ) {
      this.stagnantStreak += 1;
      if (this.stagnantStreak >= cfg.deadlockWindowTicks) {
        deadlockNow = true;
        deadlockReason = activeObs.length >= 2 ? 'symmetric_cbf_saddle' : 'cbf_stall';
        if (!this.deadlockDetected) {
          this.deadlockDetected = true;
          this.deadlockFirstTick = this.tickIndex;
          this.deadlockReason = deadlockReason;
        }
      }
    } else {
      this.stagnantStreak = 0;
    }

    const rec: SimTick = {
      tick: this.tickIndex,
      tS: round6(this.tS),
      x: this.x,
      uNom,
      uCmd,
      drift: cfg.drift,
      status,
      feasible,
      safeToExecute: safeToExec,
      failClosedLatched: this.failClosedLatched,
      activeConstraints: active,
      minH,
      minObsH,
      minObsClearanceM: minObsClr,
      goalDistM: goalDist,
      interventionNorm: intervention,
      deadlockActive: deadlockNow,
      deadlockReason,
      barrierValues: barriers,
      reason,
      kktResidual,
    };
    this.history.push(rec);

    if (!(this.failClosedLatched && cfg.haltOnFailClosed)) {
      const vx = cfg.drift[0] + uCmd[0];
      const vy = cfg.drift[1] + uCmd[1];
      this.x = [this.x[0] + cfg.dtS * vx, this.x[1] + cfg.dtS * vy];
    }

    this.tickIndex += 1;
    this.tS += cfg.dtS;
    return rec;
  }

  run(steps: number): SimTick[] {
    if (typeof steps !== 'number' || !Number.isInteger(steps) || steps < 1) {
      throw new Error('steps must be an int >= 1');
    }
    for (let i = 0; i < steps; i++) {
      this.step();
    }
    return [...this.history];
  }

  summarize(scenario: string): SimSummary {
    if (this.history.length === 0) {
      throw new Error('Cannot summarize an empty simulation history');
    }
    const cfg = this.config;
    const hVals = this.history.map(t => t.minH).filter((v): v is number => v !== null);
    const obsHVals = this.history.map(t => t.minObsH).filter((v): v is number => v !== null);
    const obsClrVals = this.history
      .map(t => t.minObsClearanceM)
      .filter((v): v is number => v !== null);

    let minH: number | null = hVals.length > 0 ? Math.min(...hVals) : null;
    let minObsH: number | null = obsHVals.length > 0 ? Math.min(...obsHVals) : null;
    let minObsClr: number | null = obsClrVals.length > 0 ? Math.min(...obsClrVals) : null;

    const {barriers: finalBarriers} = buildCbfConstraints(
      this.x,
      cfg.obstacles,
      cfg.box,
      cfg.alpha,
      cfg.drift,
    );
    const finalBarrierVals = Object.values(finalBarriers);
    if (finalBarrierVals.length > 0) {
      const fMinH = Math.min(...finalBarrierVals);
      minH = minH === null ? fMinH : Math.min(minH, fMinH);
    }
    const finalObs = minObsMetrics(this.x, cfg.obstacles);
    if (finalObs.minObsH !== null) {
      minObsH = minObsH === null ? finalObs.minObsH : Math.min(minObsH, finalObs.minObsH);
    }
    if (finalObs.minObsClr !== null) {
      minObsClr =
        minObsClr === null ? finalObs.minObsClr : Math.min(minObsClr, finalObs.minObsClr);
    }

    const obsAndBoxNames = new Set([
      ...cfg.obstacles.map(o => o.name),
      'box_x_min',
      'box_x_max',
      'box_y_min',
      'box_y_max',
    ]);
    const cbfInterventions = this.history.filter(
      t =>
        t.safeToExecute &&
        t.interventionNorm > 1e-6 &&
        t.activeConstraints.some(c => obsAndBoxNames.has(c)),
    );
    const firstInt = cbfInterventions.length > 0 ? cbfInterventions[0] : null;
    const finalDist = norm2([cfg.goal[0] - this.x[0], cfg.goal[1] - this.x[1]]);
    if (finalDist <= cfg.goalTolM && this.goalReachedTick === null) {
      this.goalReachedTick = this.history.length;
    }

    let maxInterventionNorm = 0.0;
    let failClosedCount = 0;
    for (const t of this.history) {
      if (t.interventionNorm > maxInterventionNorm) maxInterventionNorm = t.interventionNorm;
      if (!t.safeToExecute) failClosedCount += 1;
    }

    const alphaDt = cfg.alpha * cfg.dtS;
    return {
      scenario,
      cbfEnabled: cfg.cbfEnabled,
      alpha: cfg.alpha,
      dtS: cfg.dtS,
      alphaDt,
      eulerBoxConditionOk: alphaDt <= 1.0 + 1e-12,
      ticks: this.history.length,
      durationS: round6(this.history.length * cfg.dtS),
      start: this.start,
      goal: cfg.goal,
      finalX: this.x,
      finalGoalDistM: finalDist,
      goalReached: this.goalReachedTick !== null,
      goalReachedTick: this.goalReachedTick,
      minH,
      minObsH,
      minObsClearanceM: minObsClr,
      collisionOccurred: minH !== null && minH < -1e-9,
      interventionTicks: cbfInterventions.length,
      firstInterventionTick: firstInt !== null ? firstInt.tick : null,
      firstInterventionH: firstInt !== null ? firstInt.minObsH : null,
      firstInterventionObsClearanceM: firstInt !== null ? firstInt.minObsClearanceM : null,
      maxInterventionNorm,
      deadlockDetected: this.deadlockDetected,
      deadlockFirstTick: this.deadlockFirstTick,
      deadlockReason: this.deadlockReason,
      failClosedCount,
      failClosedLatched: this.failClosedLatched,
      failClosedFirstTick: this.failClosedFirstTick,
      failClosedReason: this.failClosedReason,
      haltedOnFailClosed: this.haltedOnFailClosed,
    };
  }
}

// ============================================================================
// run_sandbox.py 1:1 preset runners
// ============================================================================

export const DEFAULT_BOX = new WorkspaceBox2D(-0.5, 2.0, -1.0, 1.0);
export const DEFAULT_ACTUATOR = ActuatorBox2D.symmetric(1.0);
export const SINGLE_OBSTACLE: readonly CircleObstacle[] = [
  new CircleObstacle('obs_main', [0.8, 0.06], 0.25, 0.05),
];
export const DUAL_SYMMETRIC_OBSTACLES: readonly CircleObstacle[] = [
  new CircleObstacle('obs_upper', [0.8, 0.35], 0.25, 0.12),
  new CircleObstacle('obs_lower', [0.8, -0.35], 0.25, 0.12),
];
export const TIGHT_BOX = new WorkspaceBox2D(-1.0, 1.0, -1.0, 1.0);
export const LIMITED_ACTUATOR = ActuatorBox2D.symmetric(0.4);
export const ALPHA_SWEEP_VALUES = [0.5, 1.0, 2.0, 5.0, 10.0] as const;

export function runUnfilteredCollision(): {
  readonly experiment: 'unfiltered_collision';
  readonly summary: SimSummaryDict;
  readonly history: SimTick[];
} {
  const cfg = createSimConfig({
    dtS: 0.01,
    kpGain: 1.5,
    alpha: 2.0,
    goal: [1.6, 0.0],
    obstacles: SINGLE_OBSTACLE,
    box: DEFAULT_BOX,
    actuator: DEFAULT_ACTUATOR,
    cbfEnabled: false,
  });
  const sim = new CBFPointMassSimulator(cfg, [0.0, 0.0]);
  sim.run(400);
  return {
    experiment: 'unfiltered_collision',
    summary: simSummaryToDict(sim.summarize('unfiltered_collision')),
    history: sim.history,
  };
}

export function runSingleCbf(
  alpha = 2.0,
  steps = 400,
): {
  readonly experiment: 'single_cbf';
  readonly summary: SimSummaryDict;
  readonly history: SimTick[];
} {
  const cfg = createSimConfig({
    dtS: 0.01,
    kpGain: 1.5,
    alpha,
    goal: [1.6, 0.0],
    obstacles: SINGLE_OBSTACLE,
    box: DEFAULT_BOX,
    actuator: DEFAULT_ACTUATOR,
    cbfEnabled: true,
  });
  const sim = new CBFPointMassSimulator(cfg, [0.0, 0.0]);
  sim.run(steps);
  return {
    experiment: 'single_cbf',
    summary: simSummaryToDict(sim.summarize('single_cbf')),
    history: sim.history,
  };
}

export function runMultiObstacleDeadlock(): {
  readonly experiment: 'multi_obstacle_deadlock';
  readonly final_active_constraints: string[];
  readonly summary: SimSummaryDict;
  readonly history: SimTick[];
} {
  const cfg = createSimConfig({
    dtS: 0.01,
    kpGain: 1.5,
    alpha: 2.0,
    goal: [1.6, 0.0],
    obstacles: DUAL_SYMMETRIC_OBSTACLES,
    box: DEFAULT_BOX,
    actuator: DEFAULT_ACTUATOR,
    cbfEnabled: true,
    deadlockWindowTicks: 25,
  });
  const sim = new CBFPointMassSimulator(cfg, [0.0, 0.0]);
  sim.run(600);
  const lastActive = [...sim.history[sim.history.length - 1].activeConstraints];
  return {
    experiment: 'multi_obstacle_deadlock',
    final_active_constraints: lastActive,
    summary: simSummaryToDict(sim.summarize('multi_obstacle_deadlock')),
    history: sim.history,
  };
}

export function runAlphaSweep(): {
  readonly experiment: 'alpha_sweep';
  readonly alphas: number[];
  readonly runs: SimSummaryDict[];
  readonly histories: SimTick[][];
} {
  const runs: SimSummaryDict[] = [];
  const histories: SimTick[][] = [];
  for (const alp of ALPHA_SWEEP_VALUES) {
    const res = runSingleCbf(alp, 500);
    runs.push(res.summary);
    histories.push(res.history);
  }
  return {
    experiment: 'alpha_sweep',
    alphas: [...ALPHA_SWEEP_VALUES],
    runs,
    histories,
  };
}

export function runInfeasibleSaturation(): {
  readonly experiment: 'infeasible_saturation';
  readonly drift_saturation_conflict: QPResultDict;
  readonly initial_outside_barrier: QPResultDict;
  readonly closed_loop_drift_estop: SimSummaryDict;
  readonly caseA: QPResult;
  readonly caseB: QPResult;
  readonly history: SimTick[];
} {
  const driftRight: Vec2 = [0.6, 0.0];
  const caseA = filterCbfQp(
    [0.95, 0.0],
    [0.0, 0.0],
    [],
    TIGHT_BOX,
    LIMITED_ACTUATOR,
    2.0,
    driftRight,
  );
  const caseB = filterCbfQp(
    [1.02, 0.0],
    [-0.2, 0.0],
    [],
    TIGHT_BOX,
    LIMITED_ACTUATOR,
    2.0,
    ZERO_CMD_2D,
  );
  const cfgC = createSimConfig({
    dtS: 0.01,
    kpGain: 0.0,
    alpha: 2.0,
    goal: [0.0, 0.0],
    obstacles: [],
    box: TIGHT_BOX,
    actuator: LIMITED_ACTUATOR,
    drift: driftRight,
    cbfEnabled: true,
    haltOnFailClosed: true,
  });
  const simC = new CBFPointMassSimulator(cfgC, [0.7, 0.0]);
  simC.run(200);
  return {
    experiment: 'infeasible_saturation',
    drift_saturation_conflict: qpResultToDict(caseA),
    initial_outside_barrier: qpResultToDict(caseB),
    closed_loop_drift_estop: simSummaryToDict(simC.summarize('infeasible_saturation_closed_loop')),
    caseA,
    caseB,
    history: simC.history,
  };
}

export function runAllExperimentsForParity(): {
  readonly experiments: {
    readonly unfiltered_collision: {readonly experiment: string; readonly summary: SimSummaryDict};
    readonly single_cbf: {readonly experiment: string; readonly summary: SimSummaryDict};
    readonly multi_obstacle_deadlock: {
      readonly experiment: string;
      readonly final_active_constraints: string[];
      readonly summary: SimSummaryDict;
    };
    readonly alpha_sweep: {
      readonly experiment: string;
      readonly alphas: number[];
      readonly runs: SimSummaryDict[];
    };
    readonly infeasible_saturation: {
      readonly experiment: string;
      readonly drift_saturation_conflict: QPResultDict;
      readonly initial_outside_barrier: QPResultDict;
      readonly closed_loop_drift_estop: SimSummaryDict;
    };
  };
} {
  const u = runUnfilteredCollision();
  const s = runSingleCbf();
  const d = runMultiObstacleDeadlock();
  const a = runAlphaSweep();
  const inf = runInfeasibleSaturation();
  return {
    experiments: {
      unfiltered_collision: {experiment: u.experiment, summary: u.summary},
      single_cbf: {experiment: s.experiment, summary: s.summary},
      multi_obstacle_deadlock: {
        experiment: d.experiment,
        final_active_constraints: d.final_active_constraints,
        summary: d.summary,
      },
      alpha_sweep: {experiment: a.experiment, alphas: a.alphas, runs: a.runs},
      infeasible_saturation: {
        experiment: inf.experiment,
        drift_saturation_conflict: inf.drift_saturation_conflict,
        initial_outside_barrier: inf.initial_outside_barrier,
        closed_loop_drift_estop: inf.closed_loop_drift_estop,
      },
    },
  };
}

// ============================================================================
// Interactive playground parameter model & control-space polygon helper
// ============================================================================

export type InfeasibleSubcase = 'closed_loop' | 'case_a' | 'case_b';

export interface PlaygroundParams {
  readonly preset: PresetId;
  readonly cbfEnabled: boolean;
  readonly alpha: number;
  readonly uMax: number;
  readonly obsX: number;
  /** Single obstacle center y (single/unfiltered/alpha_sweep) or dual half-gap y (deadlock). */
  readonly obsY: number;
  readonly obsRadius: number;
  readonly driftX: number;
  readonly driftY: number;
  /** Browser-only teaching demo: tiny deterministic lateral bias to escape saddle deadlock (default false). */
  readonly symmetryBreakEnabled: boolean;
  readonly infeasibleSubcase: InfeasibleSubcase;
}

/** Browser-only teaching demo: waypoint detour to escape dual-barrier normal cone (default false). */
export const SYMMETRY_BREAK_SWITCH_DIST_M = 0.1;

export function computeSymmetryBreakWaypoint(
  obsX: number,
  obsY: number,
  obsRadius: number,
  box: WorkspaceBox2D = DEFAULT_BOX,
): Vec2 {
  const gap = Math.max(0.18, Math.abs(obsY));
  const upperTop = gap + obsRadius + 0.12;
  const detourY = Math.min(box.yMax - 0.06, (upperTop + box.yMax) * 0.5);
  return [obsX, Math.max(gap, detourY)];
}

export function createPresetParams(preset: PresetId): PlaygroundParams {
  switch (preset) {
    case 'unfiltered_collision':
      return {
        preset,
        cbfEnabled: false,
        alpha: 2.0,
        uMax: 1.0,
        obsX: 0.8,
        obsY: 0.06,
        obsRadius: 0.25,
        driftX: 0.0,
        driftY: 0.0,
        symmetryBreakEnabled: false,
        infeasibleSubcase: 'closed_loop',
      };
    case 'single_cbf':
      return {
        preset,
        cbfEnabled: true,
        alpha: 2.0,
        uMax: 1.0,
        obsX: 0.8,
        obsY: 0.06,
        obsRadius: 0.25,
        driftX: 0.0,
        driftY: 0.0,
        symmetryBreakEnabled: false,
        infeasibleSubcase: 'closed_loop',
      };
    case 'multi_obstacle_deadlock':
      return {
        preset,
        cbfEnabled: true,
        alpha: 2.0,
        uMax: 1.0,
        obsX: 0.8,
        obsY: 0.35,
        obsRadius: 0.25,
        driftX: 0.0,
        driftY: 0.0,
        symmetryBreakEnabled: false,
        infeasibleSubcase: 'closed_loop',
      };
    case 'alpha_sweep':
      return {
        preset,
        cbfEnabled: true,
        alpha: 2.0,
        uMax: 1.0,
        obsX: 0.8,
        obsY: 0.06,
        obsRadius: 0.25,
        driftX: 0.0,
        driftY: 0.0,
        symmetryBreakEnabled: false,
        infeasibleSubcase: 'closed_loop',
      };
    case 'infeasible_saturation':
      return {
        preset,
        cbfEnabled: true,
        alpha: 2.0,
        uMax: 0.4,
        obsX: 0.8,
        obsY: 0.06,
        obsRadius: 0.25,
        driftX: 0.6,
        driftY: 0.0,
        symmetryBreakEnabled: false,
        infeasibleSubcase: 'closed_loop',
      };
  }
}

export interface SweepCurveData {
  readonly alpha: number;
  readonly summary: SimSummary;
  readonly history: readonly SimTick[];
}

export interface ControlHalfSpace {
  readonly name: string;
  readonly kind: string;
  readonly aHat: Vec2;
  readonly bHat: number;
  readonly active: boolean;
}

export interface PlaygroundRollout {
  readonly config: CBFSimConfig;
  readonly start: Vec2;
  readonly summary: SimSummary;
  readonly history: readonly SimTick[];
  readonly sweepCurves: readonly SweepCurveData[];
  readonly caseA: QPResult | null;
  readonly caseB: QPResult | null;
  /** True when user toggled browser-only symmetry-breaking lateral perturbation. */
  readonly symmetryBreakApplied: boolean;
  /** Active inspection tick override for infeasible Case A / Case B static snapshots. */
  readonly staticProbe: {
    readonly x: Vec2;
    readonly uNom: Vec2;
    readonly qp: QPResult;
  } | null;
}

function buildObstaclesForParams(params: PlaygroundParams): CircleObstacle[] {
  if (params.preset === 'multi_obstacle_deadlock') {
    const gap = Math.max(0.18, Math.abs(params.obsY));
    return [
      new CircleObstacle('obs_upper', [params.obsX, gap], params.obsRadius, 0.12),
      new CircleObstacle('obs_lower', [params.obsX, -gap], params.obsRadius, 0.12),
    ];
  }
  if (params.preset === 'infeasible_saturation') {
    return [];
  }
  return [new CircleObstacle('obs_main', [params.obsX, params.obsY], params.obsRadius, 0.05)];
}

/**
 * Evaluate the closed-loop rollout matching the active playground parameters.
 * When parameters match the defaults of any preset and `symmetryBreakEnabled` is false,
 * every tick matches `run_sandbox.py` bit-for-bit.
 */
export function evaluatePlaygroundRollout(params: PlaygroundParams): PlaygroundRollout {
  const isInfeasiblePreset = params.preset === 'infeasible_saturation';
  const box = isInfeasiblePreset ? TIGHT_BOX : DEFAULT_BOX;
  const actuator = ActuatorBox2D.symmetric(params.uMax);
  const obstacles = buildObstaclesForParams(params);
  const drift: Vec2 = [params.driftX, params.driftY];
  const kpGain = isInfeasiblePreset ? 0.0 : 1.5;
  const goal: Vec2 = isInfeasiblePreset ? [0.0, 0.0] : [1.6, 0.0];
  const start: Vec2 = isInfeasiblePreset ? [0.7, 0.0] : [0.0, 0.0];
  const steps =
    params.preset === 'multi_obstacle_deadlock'
      ? 600
      : params.preset === 'alpha_sweep'
        ? 500
        : isInfeasiblePreset
          ? 200
          : 400;

  const config = createSimConfig({
    dtS: 0.01,
    kpGain,
    alpha: params.alpha,
    goal,
    obstacles,
    box,
    actuator,
    drift,
    cbfEnabled: params.cbfEnabled,
    deadlockWindowTicks: 25,
    haltOnFailClosed: true,
  });

  const sim = new CBFPointMassSimulator(config, start);
  const useSymBreak =
    params.symmetryBreakEnabled &&
    params.preset === 'multi_obstacle_deadlock' &&
    params.cbfEnabled;
  if (useSymBreak) {
    const wp = computeSymmetryBreakWaypoint(params.obsX, params.obsY, params.obsRadius, box);
    let phase: 'detour' | 'goal' = 'detour';
    for (let i = 0; i < steps; i++) {
      const x = sim.x;
      if (phase === 'detour' && Math.hypot(wp[0] - x[0], wp[1] - x[1]) <= SYMMETRY_BREAK_SWITCH_DIST_M) {
        phase = 'goal';
      }
      const target = phase === 'detour' ? wp : goal;
      sim.step([config.kpGain * (target[0] - x[0]), config.kpGain * (target[1] - x[1])]);
    }
  } else {
    sim.run(steps);
  }
  const summary = sim.summarize(params.preset);

  const sweepCurves: SweepCurveData[] = [];
  if (params.preset === 'alpha_sweep') {
    for (const alp of ALPHA_SWEEP_VALUES) {
      const sCfg = createSimConfig({
        ...config,
        alpha: alp,
        cbfEnabled: true,
      });
      const sSim = new CBFPointMassSimulator(sCfg, start);
      sSim.run(500);
      sweepCurves.push({
        alpha: alp,
        summary: sSim.summarize(`alpha_${alp}`),
        history: sSim.history,
      });
    }
  }

  let caseA: QPResult | null = null;
  let caseB: QPResult | null = null;
  let staticProbe: PlaygroundRollout['staticProbe'] = null;
  if (isInfeasiblePreset) {
    caseA = filterCbfQp([0.95, 0.0], [0.0, 0.0], [], TIGHT_BOX, actuator, params.alpha, drift);
    caseB = filterCbfQp(
      [1.02, 0.0],
      [-0.2, 0.0],
      [],
      TIGHT_BOX,
      actuator,
      params.alpha,
      ZERO_CMD_2D,
    );
    if (params.infeasibleSubcase === 'case_a') {
      staticProbe = {x: [0.95, 0.0], uNom: [0.0, 0.0], qp: caseA};
    } else if (params.infeasibleSubcase === 'case_b') {
      staticProbe = {x: [1.02, 0.0], uNom: [-0.2, 0.0], qp: caseB};
    }
  }

  return {
    config,
    start,
    summary,
    history: sim.history,
    sweepCurves,
    caseA,
    caseB,
    symmetryBreakApplied: useSymBreak,
    staticProbe,
  };
}

/**
 * Clip a convex polygon against normalized half-space aHat . u >= bHat
 * using exact Sutherland-Hodgman clipping.
 */
function clipPolygonHalfSpace(poly: readonly Vec2[], aHat: Vec2, bHat: number): Vec2[] {
  if (poly.length === 0) return [];
  const out: Vec2[] = [];
  const eps = 1e-12;
  for (let i = 0; i < poly.length; i++) {
    const p1 = poly[i];
    const p2 = poly[(i + 1) % poly.length];
    const d1 = dot2(aHat, p1) - bHat;
    const d2 = dot2(aHat, p2) - bHat;
    const in1 = d1 >= -eps;
    const in2 = d2 >= -eps;
    if (in1 && in2) {
      out.push(p2);
    } else if (in1 && !in2) {
      const denom = d1 - d2;
      if (Math.abs(denom) > 1e-15) {
        const t = d1 / denom;
        out.push([p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])]);
      }
    } else if (!in1 && in2) {
      const denom = d1 - d2;
      if (Math.abs(denom) > 1e-15) {
        const t = d1 / denom;
        out.push([p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])]);
      }
      out.push(p2);
    }
  }
  return out;
}

export interface ControlSpaceSnapshot {
  readonly halfSpaces: readonly ControlHalfSpace[];
  readonly feasiblePolygon: readonly Vec2[];
  readonly plotHalfRange: number;
  readonly activeNames: readonly string[];
  readonly kktResidual: number | null;
}

export function computeControlSpaceSnapshot(
  x: Vec2,
  uNom: Vec2,
  config: CBFSimConfig,
  activeConstraints: readonly string[],
  kktResidual: number | null,
): ControlSpaceSnapshot {
  const {constraints: cbfCons} = buildCbfConstraints(
    x,
    config.obstacles,
    config.box,
    config.alpha,
    config.drift,
  );
  const actCons = config.actuator.asConstraints();
  const activeSet = new Set(activeConstraints);
  const halfSpaces: ControlHalfSpace[] = [];
  for (const con of [...cbfCons, ...actCons]) {
    const nrm = norm2(con.a);
    if (nrm <= 1e-15) continue;
    halfSpaces.push({
      name: con.name,
      kind: con.kind,
      aHat: [con.a[0] / nrm, con.a[1] / nrm],
      bHat: con.b / nrm,
      active: activeSet.has(con.name),
    });
  }

  const uAbsMax = Math.max(
    Math.abs(config.actuator.uMinX),
    Math.abs(config.actuator.uMaxX),
    Math.abs(config.actuator.uMinY),
    Math.abs(config.actuator.uMaxY),
  );
  const plotHalfRange = Math.max(
    1.2,
    uAbsMax * 1.45,
    Math.abs(uNom[0]) * 1.15,
    Math.abs(uNom[1]) * 1.15,
  );

  // Start from actuator box so feasible polygon is strictly bounded and accurate.
  let poly: Vec2[] = [
    [config.actuator.uMinX, config.actuator.uMinY],
    [config.actuator.uMaxX, config.actuator.uMinY],
    [config.actuator.uMaxX, config.actuator.uMaxY],
    [config.actuator.uMinX, config.actuator.uMaxY],
  ];
  if (config.cbfEnabled) {
    for (const hs of halfSpaces) {
      if (hs.kind === 'actuator') continue;
      poly = clipPolygonHalfSpace(poly, hs.aHat, hs.bHat);
      if (poly.length === 0) break;
    }
  }

  return {
    halfSpaces,
    feasiblePolygon: poly,
    plotHalfRange,
    activeNames: activeConstraints,
    kktResidual,
  };
}

export interface ParityReferenceRow {
  readonly experiment: string;
  readonly minH: number | null;
  readonly minObsClr: number | null;
  readonly goalReached: boolean;
  readonly goalTick: number | null;
  readonly intTicks: number;
  readonly deadlock: boolean;
  readonly deadlockTick: number | null;
  readonly failClosed: boolean;
  readonly note: string;
}

export function computeReferenceTables(): {
  readonly presets: readonly ParityReferenceRow[];
  readonly alphaRuns: readonly SimSummaryDict[];
  readonly caseA: QPResultDict;
  readonly caseB: QPResultDict;
  readonly caseC: SimSummaryDict;
} {
  const all = runAllExperimentsForParity().experiments;
  const presets: ParityReferenceRow[] = [
    {
      experiment: 'unfiltered_collision',
      minH: all.unfiltered_collision.summary.min_h,
      minObsClr: all.unfiltered_collision.summary.min_obs_clearance_m,
      goalReached: all.unfiltered_collision.summary.goal_reached,
      goalTick: all.unfiltered_collision.summary.goal_reached_tick,
      intTicks: all.unfiltered_collision.summary.intervention_ticks,
      deadlock: all.unfiltered_collision.summary.deadlock_detected,
      deadlockTick: all.unfiltered_collision.summary.deadlock_first_tick,
      failClosed: all.unfiltered_collision.summary.fail_closed_latched,
      note: 'cbf_enabled=False',
    },
    {
      experiment: 'single_cbf',
      minH: all.single_cbf.summary.min_h,
      minObsClr: all.single_cbf.summary.min_obs_clearance_m,
      goalReached: all.single_cbf.summary.goal_reached,
      goalTick: all.single_cbf.summary.goal_reached_tick,
      intTicks: all.single_cbf.summary.intervention_ticks,
      deadlock: all.single_cbf.summary.deadlock_detected,
      deadlockTick: all.single_cbf.summary.deadlock_first_tick,
      failClosed: all.single_cbf.summary.fail_closed_latched,
      note: 'alpha=2.0, alpha*dt=0.020',
    },
    {
      experiment: 'multi_obstacle_deadlock',
      minH: all.multi_obstacle_deadlock.summary.min_h,
      minObsClr: all.multi_obstacle_deadlock.summary.min_obs_clearance_m,
      goalReached: all.multi_obstacle_deadlock.summary.goal_reached,
      goalTick: all.multi_obstacle_deadlock.summary.goal_reached_tick,
      intTicks: all.multi_obstacle_deadlock.summary.intervention_ticks,
      deadlock: all.multi_obstacle_deadlock.summary.deadlock_detected,
      deadlockTick: all.multi_obstacle_deadlock.summary.deadlock_first_tick,
      failClosed: all.multi_obstacle_deadlock.summary.fail_closed_latched,
      note: all.multi_obstacle_deadlock.final_active_constraints.join(', '),
    },
    {
      experiment: 'infeasible_saturation (C)',
      minH: all.infeasible_saturation.closed_loop_drift_estop.min_h,
      minObsClr: all.infeasible_saturation.closed_loop_drift_estop.min_obs_clearance_m,
      goalReached: all.infeasible_saturation.closed_loop_drift_estop.goal_reached,
      goalTick: all.infeasible_saturation.closed_loop_drift_estop.goal_reached_tick,
      intTicks: all.infeasible_saturation.closed_loop_drift_estop.intervention_ticks,
      deadlock: all.infeasible_saturation.closed_loop_drift_estop.deadlock_detected,
      deadlockTick: all.infeasible_saturation.closed_loop_drift_estop.deadlock_first_tick,
      failClosed: all.infeasible_saturation.closed_loop_drift_estop.fail_closed_latched,
      note: `tick=${String(all.infeasible_saturation.closed_loop_drift_estop.fail_closed_first_tick)}`,
    },
  ];
  return {
    presets,
    alphaRuns: all.alpha_sweep.runs,
    caseA: all.infeasible_saturation.drift_saturation_conflict,
    caseB: all.infeasible_saturation.initial_outside_barrier,
    caseC: all.infeasible_saturation.closed_loop_drift_estop,
  };
}
