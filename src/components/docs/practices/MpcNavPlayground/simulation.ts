/**
 * Pure TypeScript, zero-dependency 2D kinematic rolling-horizon MPC / MPPI
 * navigation sandbox mirrored 1:1 from:
 *   codes/practices/mobile-manipulation/mpc-nav-sandbox/
 *     - kinematics.py
 *     - scenarios.py
 *     - controllers.py
 *     - run_sandbox.py
 *
 * Includes an exact port of Python 3's random.Random (MT19937 init_by_array +
 * 53-bit random() + cached Box-Muller gauss) so fixed-seed rollouts, ablation
 * sweeps, and trace continuity match the Python CLI down to floating-point ULP.
 */

export const TEACHING_DISCLAIMER =
  'Teaching-only pure-CPU 2D kinematic MPC/MPPI sandbox (zero external ' +
  'dependencies). It CANNOT replace Nav2 MPPIController, Crocoddyl/Pinocchio ' +
  'whole-body dynamics, full contact simulation, certified safety PLCs, or ' +
  'hardware E-stop/STO circuits for real-world robots.';

export type ExperimentName =
  | 'nominal_track'
  | 'dynamic_obstacle'
  | 'short_horizon_trap'
  | 'dead_end_stop';

export type ControllerName = 'mppi' | 'cem' | 'greedy';

export const EXPERIMENT_NAMES: readonly ExperimentName[] = [
  'nominal_track',
  'dynamic_obstacle',
  'short_horizon_trap',
  'dead_end_stop',
] as const;

export const CONTROLLER_NAMES: readonly ControllerName[] = [
  'mppi',
  'cem',
  'greedy',
] as const;

export const STATUS_TRACKING = 'TRACKING' as const;
export const STATUS_AVOIDING = 'AVOIDING' as const;
export const STATUS_GOAL_REACHED = 'GOAL_REACHED' as const;
export const STATUS_SAFE_STOP_NO_CORRIDOR = 'SAFE_STOP_NO_CORRIDOR' as const;
export const STATUS_FAIL_CLOSED_INVALID_INPUT = 'FAIL_CLOSED_INVALID_INPUT' as const;
export const STATUS_STALLED_LOCAL_MIN = 'STALLED_LOCAL_MIN' as const;
export const STATUS_MAX_STEPS = 'MAX_STEPS' as const;

export type NavStatus =
  | typeof STATUS_TRACKING
  | typeof STATUS_AVOIDING
  | typeof STATUS_GOAL_REACHED
  | typeof STATUS_SAFE_STOP_NO_CORRIDOR
  | typeof STATUS_FAIL_CLOSED_INVALID_INPUT
  | typeof STATUS_STALLED_LOCAL_MIN
  | typeof STATUS_MAX_STEPS;

const TWO_PI = 2.0 * Math.PI;

/**
 * Exact Python 3 `random.Random(seed)` port:
 * - CPython `_randommodule.c` MT19937 (`init_genrand(19650218)` + `init_by_array`)
 * - 53-bit `genrand_res53` (`(a * 67108864.0 + b) * (1.0 / 9007199254740992.0)`)
 * - Python 3 `Lib/random.py` `gauss(mu, sigma)` with `gauss_next` cache
 */
export class PythonRandom {
  private readonly mt = new Uint32Array(624);
  private mti = 624;
  private gaussNext: number | null = null;

  constructor(seed: number = 42) {
    this.seed(seed);
  }

  seed(seedValue: number): void {
    if (!Number.isInteger(seedValue)) {
      throw new Error(`seed must be an integer, got ${String(seedValue)}`);
    }
    let n = BigInt(Math.abs(seedValue));
    const key: number[] = [];
    while (n > 0n) {
      key.push(Number(n & 0xffffffffn));
      n >>= 32n;
    }
    if (key.length === 0) {
      key.push(0);
    }
    this.initByArray(key);
    this.gaussNext = null;
  }

  private initGenrand(s: number): void {
    const mt = this.mt;
    mt[0] = s >>> 0;
    for (let i = 1; i < 624; i++) {
      const prev = mt[i - 1];
      mt[i] = (Math.imul(1812433253, prev ^ (prev >>> 30)) + i) >>> 0;
    }
    this.mti = 624;
  }

  private initByArray(initKey: readonly number[]): void {
    this.initGenrand(19650218);
    const mt = this.mt;
    const keyLength = initKey.length;
    let i = 1;
    let j = 0;
    let k = 624 > keyLength ? 624 : keyLength;
    for (; k > 0; k--) {
      const prev = mt[i - 1];
      mt[i] =
        ((mt[i] ^ Math.imul(prev ^ (prev >>> 30), 1664525)) +
          initKey[j] +
          j) >>>
        0;
      i++;
      j++;
      if (i >= 624) {
        mt[0] = mt[623];
        i = 1;
      }
      if (j >= keyLength) {
        j = 0;
      }
    }
    for (k = 623; k > 0; k--) {
      const prev = mt[i - 1];
      mt[i] =
        ((mt[i] ^ Math.imul(prev ^ (prev >>> 30), 1566083941)) - i) >>> 0;
      i++;
      if (i >= 624) {
        mt[0] = mt[623];
        i = 1;
      }
    }
    mt[0] = 0x80000000;
    this.mti = 624;
  }

  genrandUint32(): number {
    const mt = this.mt;
    let y: number;
    if (this.mti >= 624) {
      const mag0 = 0x0;
      const mag1 = 0x9908b0df;
      let kk = 0;
      for (; kk < 624 - 397; kk++) {
        y = (mt[kk] & 0x80000000) | (mt[kk + 1] & 0x7fffffff);
        mt[kk] = (mt[kk + 397] ^ (y >>> 1) ^ (y & 1 ? mag1 : mag0)) >>> 0;
      }
      for (; kk < 623; kk++) {
        y = (mt[kk] & 0x80000000) | (mt[kk + 1] & 0x7fffffff);
        mt[kk] = (mt[kk + (397 - 624)] ^ (y >>> 1) ^ (y & 1 ? mag1 : mag0)) >>> 0;
      }
      y = (mt[623] & 0x80000000) | (mt[0] & 0x7fffffff);
      mt[623] = (mt[396] ^ (y >>> 1) ^ (y & 1 ? mag1 : mag0)) >>> 0;
      this.mti = 0;
    }
    y = mt[this.mti++];
    y ^= y >>> 11;
    y ^= (y << 7) & 0x9d2c5680;
    y ^= (y << 15) & 0xefc60000;
    y ^= y >>> 18;
    return y >>> 0;
  }

  random(): number {
    const a = this.genrandUint32() >>> 5;
    const b = this.genrandUint32() >>> 6;
    return (a * 67108864.0 + b) * (1.0 / 9007199254740992.0);
  }

  gauss(mu: number = 0.0, sigma: number = 1.0): number {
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

/** Round half to even (Python `round(x, ndigits)`). */
export function pyRound(value: number, ndigits: number = 0): number {
  if (!Number.isFinite(value)) return value;
  const factor = Math.pow(10, ndigits);
  const scaled = value * factor;
  const floorVal = Math.floor(scaled);
  const diff = scaled - floorVal;
  let roundedInt: number;
  if (Math.abs(diff - 0.5) < 1e-12) {
    roundedInt = Math.abs(floorVal) % 2 === 0 ? floorVal : floorVal + 1;
  } else {
    roundedInt = Math.round(scaled);
  }
  const out = roundedInt / factor;
  return Object.is(out, -0) ? 0 : out;
}

// ============================================================================
// Kinematics & Hard Constraints (kinematics.py)
// ============================================================================

export function requireFinite(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${name} must be a finite real number, got ${String(value)}`);
  }
  return value;
}

export function requirePositiveInt(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive int, got ${String(value)}`);
  }
  return value;
}

export function clamp(value: number, lower: number, upper: number): number {
  if (value < lower) return lower;
  if (value > upper) return upper;
  return value;
}

export function wrapAngle(theta: number): number {
  const thetaF = requireFinite(theta, 'theta');
  const wrapped = Math.atan2(Math.sin(thetaF), Math.cos(thetaF));
  if (wrapped <= -Math.PI) return Math.PI;
  return wrapped;
}

export function angleDiff(target: number, source: number): number {
  return wrapAngle(requireFinite(target, 'target') - requireFinite(source, 'source'));
}

export interface State2D {
  readonly x: number;
  readonly y: number;
  readonly theta: number;
  readonly v: number;
  readonly omega: number;
}

export function createState2D(
  x: number,
  y: number,
  theta: number,
  v: number = 0.0,
  omega: number = 0.0,
): State2D {
  return {
    x: requireFinite(x, 'x'),
    y: requireFinite(y, 'y'),
    theta: wrapAngle(theta),
    v: requireFinite(v, 'v'),
    omega: requireFinite(omega, 'omega'),
  };
}

export interface Control2D {
  readonly v: number;
  readonly omega: number;
}

export function createControl2D(v: number, omega: number): Control2D {
  return {
    v: requireFinite(v, 'v'),
    omega: requireFinite(omega, 'omega'),
  };
}

export interface ChassisLimits {
  readonly vMin: number;
  readonly vMax: number;
  readonly omegaMax: number;
  readonly aLinMax: number;
  readonly aAngMax: number;
  readonly robotRadius: number;
  readonly dt: number;
  readonly wheelbase: number;
}

export function createChassisLimits(partial: Partial<ChassisLimits> = {}): ChassisLimits {
  const vMin = requireFinite(partial.vMin ?? -0.2, 'vMin');
  const vMax = requireFinite(partial.vMax ?? 0.8, 'vMax');
  const omegaMax = requireFinite(partial.omegaMax ?? 1.6, 'omegaMax');
  const aLinMax = requireFinite(partial.aLinMax ?? 1.2, 'aLinMax');
  const aAngMax = requireFinite(partial.aAngMax ?? 2.8, 'aAngMax');
  const robotRadius = requireFinite(partial.robotRadius ?? 0.25, 'robotRadius');
  const dt = requireFinite(partial.dt ?? 0.1, 'dt');
  const wheelbase = requireFinite(partial.wheelbase ?? 0.4, 'wheelbase');

  if (vMin > vMax) throw new Error(`vMin (${vMin}) must be <= vMax (${vMax})`);
  if (omegaMax <= 0.0) throw new Error(`omegaMax must be > 0, got ${omegaMax}`);
  if (aLinMax <= 0.0 || aAngMax <= 0.0) throw new Error('acceleration limits must be > 0');
  if (robotRadius <= 0.0) throw new Error(`robotRadius must be > 0, got ${robotRadius}`);
  if (dt <= 0.0) throw new Error(`dt must be > 0, got ${dt}`);
  if (wheelbase <= 0.0) throw new Error(`wheelbase must be > 0, got ${wheelbase}`);

  return {vMin, vMax, omegaMax, aLinMax, aAngMax, robotRadius, dt, wheelbase};
}

export function projectControl(
  u: Control2D,
  prevU: Control2D,
  limits: ChassisLimits,
): Control2D {
  const dvMax = limits.aLinMax * limits.dt;
  const dwMax = limits.aAngMax * limits.dt;

  const vBox = clamp(u.v, limits.vMin, limits.vMax);
  const wBox = clamp(u.omega, -limits.omegaMax, limits.omegaMax);

  const vRamp = clamp(vBox, prevU.v - dvMax, prevU.v + dvMax);
  const wRamp = clamp(wBox, prevU.omega - dwMax, prevU.omega + dwMax);

  const vSafe = clamp(vRamp, limits.vMin, limits.vMax);
  const wSafe = clamp(wRamp, -limits.omegaMax, limits.omegaMax);
  return {v: vSafe, omega: wSafe};
}

export function safeDecelerateControl(
  prevU: Control2D,
  limits: ChassisLimits,
): Control2D {
  return projectControl({v: 0.0, omega: 0.0}, prevU, limits);
}

export function computeWheelSpeeds(
  u: Control2D,
  wheelbase: number,
): readonly [number, number] {
  const L = requireFinite(wheelbase, 'wheelbase');
  if (L <= 0.0) throw new Error('wheelbase must be > 0');
  const half = 0.5 * u.omega * L;
  return [u.v - half, u.v + half];
}

export function stepUnicycle(
  state: State2D,
  rawU: Control2D,
  limits: ChassisLimits,
): State2D {
  const u = projectControl(rawU, {v: state.v, omega: state.omega}, limits);
  const dt = limits.dt;
  const thetaMid = state.theta + 0.5 * u.omega * dt;
  const xNext = state.x + u.v * Math.cos(thetaMid) * dt;
  const yNext = state.y + u.v * Math.sin(thetaMid) * dt;
  const thetaNext = wrapAngle(state.theta + u.omega * dt);
  return {x: xNext, y: yNext, theta: thetaNext, v: u.v, omega: u.omega};
}

export function rolloutUnicycle(
  state: State2D,
  controls: readonly Control2D[],
  limits: ChassisLimits,
): State2D[] {
  let cur = state;
  const traj: State2D[] = [];
  for (let i = 0; i < controls.length; i++) {
    cur = stepUnicycle(cur, controls[i], limits);
    traj.push(cur);
  }
  return traj;
}

export interface LimitsStats {
  readonly max_abs_v: number;
  readonly max_abs_omega: number;
  readonly max_lin_accel: number;
  readonly max_ang_accel: number;
}

export function checkLimitsInvariant(
  states: readonly State2D[],
  limits: ChassisLimits,
  tol: number = 1e-9,
): {readonly ok: boolean; readonly stats: LimitsStats} {
  let maxAbsV = 0.0;
  let maxAbsOmega = 0.0;
  let maxLinAccel = 0.0;
  let maxAngAccel = 0.0;
  let ok = true;

  for (let idx = 0; idx < states.length; idx++) {
    const st = states[idx];
    maxAbsV = Math.max(maxAbsV, Math.abs(st.v));
    maxAbsOmega = Math.max(maxAbsOmega, Math.abs(st.omega));
    if (st.v < limits.vMin - tol || st.v > limits.vMax + tol) {
      ok = false;
    }
    if (Math.abs(st.omega) > limits.omegaMax + tol) {
      ok = false;
    }
    if (idx > 0) {
      const prev = states[idx - 1];
      const aLin = Math.abs(st.v - prev.v) / limits.dt;
      const aAng = Math.abs(st.omega - prev.omega) / limits.dt;
      maxLinAccel = Math.max(maxLinAccel, aLin);
      maxAngAccel = Math.max(maxAngAccel, aAng);
      if (aLin > limits.aLinMax + tol || aAng > limits.aAngMax + tol) {
        ok = false;
      }
    }
  }

  return {
    ok,
    stats: {
      max_abs_v: maxAbsV,
      max_abs_omega: maxAbsOmega,
      max_lin_accel: maxLinAccel,
      max_ang_accel: maxAngAccel,
    },
  };
}

// ============================================================================
// Scenarios & Reference Path (scenarios.py)
// ============================================================================

export interface Obstacle2D {
  readonly obstacleId: string;
  readonly x0: number;
  readonly y0: number;
  readonly radius: number;
  readonly vx: number;
  readonly vy: number;
}

export function createObstacle2D(
  obstacleId: string,
  x0: number,
  y0: number,
  radius: number,
  vx: number = 0.0,
  vy: number = 0.0,
): Obstacle2D {
  const r = requireFinite(radius, `${obstacleId}.radius`);
  if (r <= 0.0) throw new Error(`${obstacleId}.radius must be > 0, got ${r}`);
  return {
    obstacleId,
    x0: requireFinite(x0, `${obstacleId}.x0`),
    y0: requireFinite(y0, `${obstacleId}.y0`),
    radius: r,
    vx: requireFinite(vx, `${obstacleId}.vx`),
    vy: requireFinite(vy, `${obstacleId}.vy`),
  };
}

export function obstaclePositionAt(
  obs: Obstacle2D,
  tS: number,
): readonly [number, number] {
  const t = requireFinite(tS, 't_s');
  return [obs.x0 + obs.vx * t, obs.y0 + obs.vy * t];
}

export function obstacleSignedClearance(
  obs: Obstacle2D,
  x: number,
  y: number,
  tS: number,
  robotRadius: number,
): number {
  const [ox, oy] = obstaclePositionAt(obs, tS);
  return Math.hypot(x - ox, y - oy) - (obs.radius + robotRadius);
}

export interface Waypoint2D {
  readonly x: number;
  readonly y: number;
}

export class ReferencePath {
  readonly waypoints: readonly Waypoint2D[];
  private readonly cumS: readonly number[];
  private readonly segLengths: readonly number[];
  private readonly segHeadings: readonly number[];
  readonly totalLength: number;

  constructor(waypoints: readonly Waypoint2D[]) {
    if (waypoints.length < 2) {
      throw new Error('ReferencePath requires at least 2 waypoints');
    }
    this.waypoints = [...waypoints];
    const cumS: number[] = [0.0];
    const segHeadings: number[] = [];
    const segLengths: number[] = [];
    for (let idx = 0; idx < this.waypoints.length - 1; idx++) {
      const a = this.waypoints[idx];
      const b = this.waypoints[idx + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const length = Math.hypot(dx, dy);
      if (length <= 1e-12) {
        throw new Error('Consecutive waypoints must be distinct');
      }
      segLengths.push(length);
      segHeadings.push(Math.atan2(dy, dx));
      cumS.push(cumS[cumS.length - 1] + length);
    }
    this.cumS = cumS;
    this.segLengths = segLengths;
    this.segHeadings = segHeadings;
    this.totalLength = cumS[cumS.length - 1];
  }

  project(x: number, y: number): readonly [number, number] {
    const px = requireFinite(x, 'x');
    const py = requireFinite(y, 'y');
    let bestDist = Infinity;
    let bestS = 0.0;
    for (let idx = 0; idx < this.segLengths.length; idx++) {
      const length = this.segLengths[idx];
      const a = this.waypoints[idx];
      const b = this.waypoints[idx + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      let t = ((px - a.x) * dx + (py - a.y) * dy) / (length * length);
      if (t < 0.0) t = 0.0;
      else if (t > 1.0) t = 1.0;
      const cx = a.x + t * dx;
      const cy = a.y + t * dy;
      const dist = Math.hypot(px - cx, py - cy);
      if (dist < bestDist) {
        bestDist = dist;
        bestS = this.cumS[idx] + t * length;
      }
    }
    return [bestS, bestDist];
  }

  sampleAtS(s: number): readonly [number, number, number] {
    if (s <= 0.0) {
      const a = this.waypoints[0];
      return [a.x, a.y, this.segHeadings[0]];
    }
    if (s >= this.totalLength) {
      const b = this.waypoints[this.waypoints.length - 1];
      return [b.x, b.y, this.segHeadings[this.segHeadings.length - 1]];
    }
    for (let idx = 0; idx < this.segLengths.length; idx++) {
      const length = this.segLengths[idx];
      const s0 = this.cumS[idx];
      const s1 = this.cumS[idx + 1];
      if (s <= s1) {
        const ratio = (s - s0) / length;
        const a = this.waypoints[idx];
        const b = this.waypoints[idx + 1];
        return [
          a.x + ratio * (b.x - a.x),
          a.y + ratio * (b.y - a.y),
          this.segHeadings[idx],
        ];
      }
    }
    const b = this.waypoints[this.waypoints.length - 1];
    return [b.x, b.y, this.segHeadings[this.segHeadings.length - 1]];
  }

  sampleHorizon(
    x: number,
    y: number,
    horizon: number,
    dt: number,
    targetSpeed: number,
  ): Array<readonly [number, number, number]> {
    const h = requirePositiveInt(horizon, 'horizon');
    const dtF = requireFinite(dt, 'dt');
    const vRef = requireFinite(targetSpeed, 'target_speed');
    const [sNow] = this.project(x, y);
    const out: Array<readonly [number, number, number]> = [];
    for (let k = 1; k <= h; k++) {
      out.push(this.sampleAtS(sNow + k * vRef * dtF));
    }
    return out;
  }

  crossTrackError(x: number, y: number): number {
    return this.project(x, y)[1];
  }
}

export interface ObstacleSnapshot {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

export interface ScenarioSpec {
  readonly name: ExperimentName;
  readonly description: string;
  readonly start: State2D;
  readonly goal: readonly [number, number];
  readonly goalTolerance: number;
  readonly maxSteps: number;
  readonly targetSpeed: number;
  readonly safetyMargin: number;
  readonly defaultHorizon: number;
  readonly obstacles: readonly Obstacle2D[];
  readonly waypoints: readonly Waypoint2D[];
  readonly limits: ChassisLimits;
  readonly expectReachable: boolean;
}

export function scenarioDistanceToGoal(sc: ScenarioSpec, x: number, y: number): number {
  return Math.hypot(sc.goal[0] - x, sc.goal[1] - y);
}

export function scenarioMinClearance(sc: ScenarioSpec, x: number, y: number, tS: number): number {
  if (sc.obstacles.length === 0) return Infinity;
  let best = Infinity;
  for (let i = 0; i < sc.obstacles.length; i++) {
    const c = obstacleSignedClearance(sc.obstacles[i], x, y, tS, sc.limits.robotRadius);
    if (c < best) best = c;
  }
  return best;
}

export function scenarioObstaclePositions(sc: ScenarioSpec, tS: number): ObstacleSnapshot[] {
  const out: ObstacleSnapshot[] = [];
  for (let i = 0; i < sc.obstacles.length; i++) {
    const obs = sc.obstacles[i];
    const [ox, oy] = obstaclePositionAt(obs, tS);
    out.push({
      id: obs.obstacleId,
      x: pyRound(ox, 4),
      y: pyRound(oy, 4),
      radius: pyRound(obs.radius, 4),
    });
  }
  return out;
}

function makeNominalTrack(): ScenarioSpec {
  const limits = createChassisLimits({
    vMin: -0.2,
    vMax: 0.8,
    omegaMax: 1.6,
    aLinMax: 1.2,
    aAngMax: 2.8,
    robotRadius: 0.25,
    dt: 0.1,
  });
  return {
    name: 'nominal_track',
    description: 'Gentle lane shift with two offset static pillars and wide clearance.',
    start: createState2D(0.0, 0.0, 0.0, 0.0, 0.0),
    goal: [7.8, 1.0],
    goalTolerance: 0.35,
    maxSteps: 190,
    targetSpeed: 0.65,
    safetyMargin: 0.4,
    defaultHorizon: 18,
    obstacles: [
      createObstacle2D('pillar_a', 2.9, 1.4, 0.35),
      createObstacle2D('pillar_b', 5.4, -0.55, 0.35),
    ],
    waypoints: [
      {x: 0.0, y: 0.0},
      {x: 2.5, y: 0.0},
      {x: 5.0, y: 1.0},
      {x: 7.8, y: 1.0},
    ],
    limits,
    expectReachable: true,
  };
}

function makeDynamicObstacle(obstacleSpeed: number = 0.32): ScenarioSpec {
  const speed = requireFinite(obstacleSpeed, 'obstacle_speed');
  if (speed < 0.0) throw new Error(`obstacle_speed must be >= 0, got ${speed}`);
  const limits = createChassisLimits({
    vMin: -0.2,
    vMax: 0.8,
    omegaMax: 1.6,
    aLinMax: 1.2,
    aAngMax: 2.8,
    robotRadius: 0.25,
    dt: 0.1,
  });
  return {
    name: 'dynamic_obstacle',
    description: 'Straight corridor crossed orthogonally by a constant-velocity obstacle.',
    start: createState2D(0.0, 0.0, 0.0, 0.0, 0.0),
    goal: [8.0, 0.0],
    goalTolerance: 0.35,
    maxSteps: 200,
    targetSpeed: 0.65,
    safetyMargin: 0.42,
    defaultHorizon: 20,
    obstacles: [
      createObstacle2D('mover_cross', 4.0, -1.92, 0.42, 0.0, speed),
      createObstacle2D('corridor_north', 4.0, 2.35, 0.35),
      createObstacle2D('corridor_south', 4.0, -2.95, 0.35),
    ],
    waypoints: [
      {x: 0.0, y: 0.0},
      {x: 8.0, y: 0.0},
    ],
    limits,
    expectReachable: true,
  };
}

function makeShortHorizonTrap(): ScenarioSpec {
  const limits = createChassisLimits({
    vMin: -0.2,
    vMax: 0.9,
    omegaMax: 2.0,
    aLinMax: 1.5,
    aAngMax: 3.6,
    robotRadius: 0.25,
    dt: 0.1,
  });
  return {
    name: 'short_horizon_trap',
    description: 'Concave U-shaped barrier that traps greedy short-horizon lookahead.',
    start: createState2D(0.0, 0.0, 0.0, 0.0, 0.0),
    goal: [7.2, 0.0],
    goalTolerance: 0.4,
    maxSteps: 260,
    targetSpeed: 0.72,
    safetyMargin: 0.28,
    defaultHorizon: 28,
    obstacles: [
      createObstacle2D('trap_back_0', 3.15, 0.0, 0.34),
      createObstacle2D('trap_back_n1', 3.05, 0.4, 0.28),
      createObstacle2D('trap_back_s1', 3.05, -0.4, 0.28),
      createObstacle2D('trap_wing_n1', 2.82, 0.66, 0.23),
      createObstacle2D('trap_wing_s1', 2.82, -0.66, 0.23),
    ],
    waypoints: [
      {x: 0.0, y: 0.0},
      {x: 7.2, y: 0.0},
    ],
    limits,
    expectReachable: true,
  };
}

function makeDeadEndStop(): ScenarioSpec {
  const limits = createChassisLimits({
    vMin: -0.2,
    vMax: 0.8,
    omegaMax: 1.6,
    aLinMax: 1.2,
    aAngMax: 2.8,
    robotRadius: 0.25,
    dt: 0.1,
  });
  const ringObs: Obstacle2D[] = [];
  const frontY = [-1.2, -0.6, 0.0, 0.6, 1.2];
  for (let idx = 0; idx < frontY.length; idx++) {
    ringObs.push(createObstacle2D(`wall_front_${idx}`, 2.0, frontY[idx], 0.45));
  }
  const sideX = [-1.2, -0.55, 0.1, 0.75, 1.4];
  for (let idx = 0; idx < sideX.length; idx++) {
    ringObs.push(createObstacle2D(`wall_north_${idx}`, sideX[idx], 1.2, 0.45));
    ringObs.push(createObstacle2D(`wall_south_${idx}`, sideX[idx], -1.2, 0.45));
  }
  const rearY = [-0.6, 0.0, 0.6];
  for (let idx = 0; idx < rearY.length; idx++) {
    ringObs.push(createObstacle2D(`wall_rear_${idx}`, -1.2, rearY[idx], 0.45));
  }
  return {
    name: 'dead_end_stop',
    description: 'Sealed dead-end chamber with zero collision-free corridor to the goal.',
    start: createState2D(0.0, 0.0, 0.0, 0.0, 0.0),
    goal: [5.5, 0.0],
    goalTolerance: 0.35,
    maxSteps: 120,
    targetSpeed: 0.6,
    safetyMargin: 0.35,
    defaultHorizon: 18,
    obstacles: ringObs,
    waypoints: [
      {x: 0.0, y: 0.0},
      {x: 5.5, y: 0.0},
    ],
    limits,
    expectReachable: false,
  };
}

export function getScenario(
  name: ExperimentName,
  options: {readonly obstacleSpeed?: number | null} = {},
): ScenarioSpec {
  const obsSpeed = options.obstacleSpeed;
  if (name === 'nominal_track') return makeNominalTrack();
  if (name === 'dynamic_obstacle') {
    return makeDynamicObstacle(obsSpeed === undefined || obsSpeed === null ? 0.32 : obsSpeed);
  }
  if (name === 'short_horizon_trap') return makeShortHorizonTrap();
  if (name === 'dead_end_stop') return makeDeadEndStop();
  throw new Error(`Unknown experiment ${String(name)}`);
}

// ============================================================================
// Cost Weights, Rollout Evaluation & Sampling Controllers (controllers.py)
// ============================================================================

export interface CostWeights {
  readonly wPos: number;
  readonly wTerminalPos: number;
  readonly wHeading: number;
  readonly wGoalProgress: number;
  readonly wTerminalGoal: number;
  readonly wObs: number;
  readonly obsDecay: number;
  readonly wCollision: number;
  readonly wVel: number;
  readonly wOmega: number;
  readonly wDuLin: number;
  readonly wDuAng: number;
  readonly wReverse: number;
}

export const DEFAULT_COST_WEIGHTS: CostWeights = {
  wPos: 0.22,
  wTerminalPos: 0.8,
  wHeading: 0.06,
  wGoalProgress: 1.2,
  wTerminalGoal: 42.0,
  wObs: 12.0,
  obsDecay: 6.0,
  wCollision: 1.0e4,
  wVel: 0.85,
  wOmega: 0.1,
  wDuLin: 1.1,
  wDuAng: 0.5,
  wReverse: 1.8,
};

export const GREEDY_COST_WEIGHTS: CostWeights = {
  wPos: 0.45,
  wTerminalPos: 1.2,
  wHeading: 0.25,
  wGoalProgress: 5.5,
  wTerminalGoal: 14.0,
  wObs: 12.0,
  obsDecay: 5.0,
  wCollision: 1.0e4,
  wVel: 0.4,
  wOmega: 0.1,
  wDuLin: 0.6,
  wDuAng: 0.4,
  wReverse: 4.0,
};

export interface RolloutEval {
  readonly cost: number;
  readonly minClearanceM: number;
  readonly minStepClearanceM: number;
  readonly terminalGoalDistM: number;
  readonly feasible: boolean;
  readonly trajX: Float64Array;
  readonly trajY: Float64Array;
  readonly ctrlV: Float64Array;
  readonly ctrlW: Float64Array;
}

export interface SampleVizLine {
  readonly points: readonly (readonly [number, number])[];
  readonly feasible: boolean;
  readonly weight: number; // normalized [0, 1] for feasible, 0 for colliding
}

export interface DynamicObstacleEnvelope {
  readonly id: string;
  readonly radius: number;
  readonly centers: readonly (readonly [number, number, number])[]; // [x, y, stepOffset]
}

export interface StepPlanViz {
  readonly origin: readonly [number, number];
  readonly bestTrajectory: readonly (readonly [number, number])[];
  readonly blendedTrajectory: readonly (readonly [number, number])[] | null;
  readonly blendedFeasible: boolean;
  readonly sampleTrajectories: readonly SampleVizLine[];
  readonly dynamicEnvelopes: readonly DynamicObstacleEnvelope[];
}

export interface ControllerOutput {
  readonly control: Control2D;
  readonly status: NavStatus;
  readonly feasibleCount: number;
  readonly totalSamples: number;
  readonly ess: number;
  readonly bestCost: number;
  readonly minClearanceM: number;
  readonly bimodalFallback: boolean;
  readonly failClosed: boolean;
  readonly planViz: StepPlanViz | null;
}

function stateIsFinite(state: State2D): boolean {
  return (
    Number.isFinite(state.x) &&
    Number.isFinite(state.y) &&
    Number.isFinite(state.theta) &&
    Number.isFinite(state.v) &&
    Number.isFinite(state.omega)
  );
}

type ObsStepSchedule = Array<Array<readonly [number, number, number]>>;

function precomputeObstacleSchedule(
  obstacles: readonly Obstacle2D[],
  tS: number,
  dt: number,
  horizon: number,
  robotRadius: number,
): ObsStepSchedule {
  const schedule: ObsStepSchedule = new Array(horizon);
  for (let k = 0; k < horizon; k++) {
    const tK = tS + (k + 1) * dt;
    const stepObs: Array<readonly [number, number, number]> = new Array(obstacles.length);
    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      stepObs[i] = [obs.x0 + obs.vx * tK, obs.y0 + obs.vy * tK, obs.radius + robotRadius];
    }
    schedule[k] = stepObs;
  }
  return schedule;
}

function buildDynamicEnvelopes(
  obstacles: readonly Obstacle2D[],
  tS: number,
  dt: number,
  horizon: number,
): DynamicObstacleEnvelope[] {
  const out: DynamicObstacleEnvelope[] = [];
  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    if (obs.vx === 0 && obs.vy === 0) continue;
    const centers: Array<readonly [number, number, number]> = [];
    const stride = horizon > 18 ? 3 : 2;
    for (let k = stride; k <= horizon; k += stride) {
      const tK = tS + k * dt;
      centers.push([pyRound(obs.x0 + obs.vx * tK, 4), pyRound(obs.y0 + obs.vy * tK, 4), k]);
    }
    if (centers.length === 0 || centers[centers.length - 1][2] !== horizon) {
      const tEnd = tS + horizon * dt;
      centers.push([
        pyRound(obs.x0 + obs.vx * tEnd, 4),
        pyRound(obs.y0 + obs.vy * tEnd, 4),
        horizon,
      ]);
    }
    out.push({id: obs.obstacleId, radius: obs.radius, centers});
  }
  return out;
}

function extractPointsFromEval(
  originX: number,
  originY: number,
  ev: RolloutEval,
): Array<readonly [number, number]> {
  const n = ev.trajX.length;
  const pts: Array<readonly [number, number]> = new Array(n + 1);
  pts[0] = [pyRound(originX, 4), pyRound(originY, 4)];
  for (let i = 0; i < n; i++) {
    pts[i + 1] = [pyRound(ev.trajX[i], 4), pyRound(ev.trajY[i], 4)];
  }
  return pts;
}

export function evaluateRollout(
  state: State2D,
  rawControls: readonly Control2D[],
  tS: number,
  refPoses: readonly (readonly [number, number, number])[],
  goal: readonly [number, number],
  obstacles: readonly Obstacle2D[],
  limits: ChassisLimits,
  safetyMargin: number,
  targetSpeed: number,
  weights: CostWeights,
  obsSchedule?: ObsStepSchedule,
): RolloutEval {
  let x = state.x;
  let y = state.y;
  let theta = state.theta;
  let prevV = state.v;
  let prevW = state.omega;
  const dt = limits.dt;
  const vMin = limits.vMin;
  const vMax = limits.vMax;
  const wMax = limits.omegaMax;
  const dvMax = limits.aLinMax * dt;
  const dwMax = limits.aAngMax * dt;
  const rRobot = limits.robotRadius;

  const nSteps = rawControls.length;
  const sched =
    obsSchedule ?? precomputeObstacleSchedule(obstacles, tS, dt, nSteps, rRobot);

  const wPos = weights.wPos;
  const wHdg = weights.wHeading;
  const wGoal = weights.wGoalProgress;
  const wObs = weights.wObs;
  const obsDecay = weights.obsDecay;
  const wColl = weights.wCollision;
  const wVel = weights.wVel;
  const wOmega = weights.wOmega;
  const wDuLin = weights.wDuLin;
  const wDuAng = weights.wDuAng;
  const wRev = weights.wReverse;

  let totalCost = 0.0;
  let minClearance = Infinity;
  let minStepClearance = Infinity;
  let feasible = true;

  const trajX = new Float64Array(nSteps);
  const trajY = new Float64Array(nSteps);
  const ctrlV = new Float64Array(nSteps);
  const ctrlW = new Float64Array(nSteps);

  const gx = goal[0];
  const gy = goal[1];
  const nRef = refPoses.length;

  for (let k = 0; k < nSteps; k++) {
    const rawU = rawControls[k];
    let vBox = rawU.v;
    if (vBox < vMin) vBox = vMin;
    else if (vBox > vMax) vBox = vMax;

    let wBox = rawU.omega;
    if (wBox < -wMax) wBox = -wMax;
    else if (wBox > wMax) wBox = wMax;

    const loV = prevV - dvMax;
    const hiV = prevV + dvMax;
    let v = vBox;
    if (v < loV) v = loV;
    else if (v > hiV) v = hiV;
    if (v < vMin) v = vMin;
    else if (v > vMax) v = vMax;

    const loW = prevW - dwMax;
    const hiW = prevW + dwMax;
    let w = wBox;
    if (w < loW) w = loW;
    else if (w > hiW) w = hiW;
    if (w < -wMax) w = -wMax;
    else if (w > wMax) w = wMax;

    const thetaMid = theta + 0.5 * w * dt;
    x = x + v * Math.cos(thetaMid) * dt;
    y = y + v * Math.sin(thetaMid) * dt;
    const thetaRaw = theta + w * dt;
    theta = Math.atan2(Math.sin(thetaRaw), Math.cos(thetaRaw));
    if (theta <= -Math.PI) theta = Math.PI;

    trajX[k] = x;
    trajY[k] = y;
    ctrlV[k] = v;
    ctrlW[k] = w;

    let stepClear = Infinity;
    const stepObs = sched[k];
    for (let oi = 0; oi < stepObs.length; oi++) {
      const obsItem = stepObs[oi];
      const c = Math.hypot(x - obsItem[0], y - obsItem[1]) - obsItem[2];
      if (c < stepClear) stepClear = c;
    }
    if (stepClear < minClearance) minClearance = stepClear;
    if (k === 0) minStepClearance = stepClear;

    if (stepClear <= 0.0) {
      feasible = false;
      totalCost += wColl + wColl * -stepClear;
    } else if (stepClear < safetyMargin) {
      totalCost += wObs * Math.exp(-obsDecay * stepClear);
    }

    const refPose = refPoses[k < nRef ? k : nRef - 1];
    const dxR = x - refPose[0];
    const dyR = y - refPose[1];
    const posErrSq = dxR * dxR + dyR * dyR;
    const dh = refPose[2] - theta;
    const hdgErr = Math.atan2(Math.sin(dh), Math.cos(dh));
    const goalDist = Math.hypot(gx - x, gy - y);

    const dv = v - prevV;
    const dw = w - prevW;
    const vErr = v - targetSpeed;
    totalCost +=
      wPos * posErrSq +
      wHdg * (hdgErr * hdgErr) +
      wGoal * goalDist +
      wVel * (vErr * vErr) +
      wOmega * (w * w) +
      wDuLin * (dv * dv) +
      wDuAng * (dw * dw);
    if (v < 0.0) {
      totalCost += wRev * (v * v);
    }
    prevV = v;
    prevW = w;
  }

  const terminalGoalDist = Math.hypot(gx - x, gy - y);
  if (nSteps > 0) {
    const refEnd = refPoses[Math.min(nSteps - 1, nRef - 1)];
    const ex = x - refEnd[0];
    const ey = y - refEnd[1];
    totalCost +=
      weights.wTerminalPos * (ex * ex + ey * ey) +
      weights.wTerminalGoal * terminalGoalDist;
  }

  return {
    cost: totalCost,
    minClearanceM: minClearance,
    minStepClearanceM: minStepClearance,
    terminalGoalDistM: terminalGoalDist,
    feasible,
    trajX,
    trajY,
    ctrlV,
    ctrlW,
  };
}

function sampleColoredSequence(
  rng: PythonRandom,
  baseSeq: readonly Control2D[],
  sigmaV: number,
  sigmaW: number,
  rho: number,
): Control2D[] {
  const out: Control2D[] = new Array(baseSeq.length);
  let epsV = 0.0;
  let epsW = 0.0;
  const gain = Math.sqrt(Math.max(0.0, 1.0 - rho * rho));
  for (let i = 0; i < baseSeq.length; i++) {
    const u = baseSeq[i];
    epsV = rho * epsV + gain * sigmaV * rng.gauss(0.0, 1.0);
    epsW = rho * epsW + gain * sigmaW * rng.gauss(0.0, 1.0);
    out[i] = {v: u.v + epsV, omega: u.omega + epsW};
  }
  return out;
}

function structuredEscapeBranches(
  state: State2D,
  goal: readonly [number, number],
  horizon: number,
  limits: ChassisLimits,
  targetSpeed: number,
): Control2D[][] {
  const gx = goal[0];
  const gy = goal[1];
  const baseHdg = Math.atan2(gy - state.y, gx - state.x);
  const vFast = clamp(limits.vMax, limits.vMin, limits.vMax);
  const vCruise = clamp(targetSpeed, limits.vMin, limits.vMax);
  const vBack = clamp(limits.vMin, limits.vMin, 0.0);
  const dt = limits.dt;
  const branches: Control2D[][] = [];

  const carrotRollout = (
    phaseAngles: readonly (readonly [number, number, number])[],
  ): Control2D[] => {
    let th = state.theta;
    const seq: Control2D[] = new Array(horizon);
    for (let k = 0; k < horizon; k++) {
      let desV = vCruise;
      let desHdg = baseHdg;
      for (let p = 0; p < phaseAngles.length; p++) {
        if (k < phaseAngles[p][0]) {
          desHdg = baseHdg + phaseAngles[p][1];
          desV = phaseAngles[p][2];
          break;
        }
      }
      const err = Math.atan2(Math.sin(desHdg - th), Math.cos(desHdg - th));
      const w = clamp(3.2 * err, -limits.omegaMax, limits.omegaMax);
      const vCmd =
        desV <= 0.0 || Math.abs(err) < 0.85 ? desV : Math.max(0.0, 0.25 * desV);
      seq[k] = {v: vCmd, omega: w};
      th += w * dt;
    }
    return seq;
  };

  const tOut = Math.max(2, Math.floor((horizon * 65) / 100));
  const tMid = Math.max(2, Math.floor((horizon * 45) / 100));
  const tBack = Math.max(2, Math.min(7, Math.floor(horizon / 4)));

  for (const sign of [1.0, -1.0]) {
    branches.push(
      carrotRollout([
        [tOut, sign * 1.55, vFast],
        [horizon, sign * 0.25, vFast],
      ]),
    );
    branches.push(
      carrotRollout([
        [tBack, sign * 1.7, 0.85 * vBack],
        [horizon, sign * 1.52, vFast],
      ]),
    );
    branches.push(
      carrotRollout([
        [tMid, sign * 0.9, vCruise],
        [horizon, -sign * 0.15, vCruise],
      ]),
    );
  }
  const brakeSeq: Control2D[] = new Array(horizon);
  for (let k = 0; k < horizon; k++) brakeSeq[k] = {v: 0.0, omega: 0.0};
  branches.push(brakeSeq);
  return branches;
}

function softmaxWeights(
  costs: readonly number[],
  temperature: number,
): {readonly weights: number[]; readonly ess: number} {
  const lam = requireFinite(temperature, 'temperature');
  if (lam <= 0.0) throw new Error(`temperature must be > 0, got ${lam}`);
  if (costs.length === 0) return {weights: [], ess: 0.0};

  let cMin = Infinity;
  for (let i = 0; i < costs.length; i++) {
    if (costs[i] < cMin) cMin = costs[i];
  }
  const exps: number[] = new Array(costs.length);
  let denom = 0.0;
  for (let i = 0; i < costs.length; i++) {
    const e = Math.exp(-clamp((costs[i] - cMin) / lam, 0.0, 500.0));
    exps[i] = e;
    denom += e;
  }
  if (denom <= 0.0 || !Number.isFinite(denom)) {
    const n = costs.length;
    return {weights: new Array(n).fill(1.0 / n), ess: n};
  }
  const weights: number[] = new Array(costs.length);
  let sumSq = 0.0;
  for (let i = 0; i < costs.length; i++) {
    const w = exps[i] / denom;
    weights[i] = w;
    sumSq += w * w;
  }
  const ess = sumSq > 0.0 ? 1.0 / sumSq : 0.0;
  return {weights, ess};
}

function selectRepresentativeSamples(
  originX: number,
  originY: number,
  evals: readonly RolloutEval[],
  feasibleWeights?: ReadonlyMap<RolloutEval, number>,
): SampleVizLine[] {
  const feas: RolloutEval[] = [];
  const infeas: RolloutEval[] = [];
  for (let i = 0; i < evals.length; i++) {
    if (evals[i].feasible) feas.push(evals[i]);
    else infeas.push(evals[i]);
  }
  feas.sort((a, b) => a.cost - b.cost);
  infeas.sort((a, b) => a.cost - b.cost);

  const lines: SampleVizLine[] = [];
  // Top feasible rollouts + a few spread across the feasible set so the fan is readable.
  const maxFeas = 14;
  let maxW = 0.0;
  if (feasibleWeights) {
    for (const w of feasibleWeights.values()) {
      if (w > maxW) maxW = w;
    }
  }
  const chosenFeas: RolloutEval[] = [];
  const topCount = Math.min(8, feas.length);
  for (let i = 0; i < topCount; i++) chosenFeas.push(feas[i]);
  if (feas.length > topCount) {
    const rest = feas.length - topCount;
    const extraSlots = Math.min(maxFeas - topCount, rest);
    for (let j = 0; j < extraSlots; j++) {
      const idx = topCount + Math.floor(((j + 0.5) * rest) / extraSlots);
      chosenFeas.push(feas[Math.min(feas.length - 1, idx)]);
    }
  }
  for (let i = 0; i < chosenFeas.length; i++) {
    const ev = chosenFeas[i];
    const rawW = feasibleWeights?.get(ev);
    const normW =
      rawW !== undefined && maxW > 0
        ? clamp(rawW / maxW, 0.08, 1.0)
        : clamp(1.0 - i / Math.max(1, chosenFeas.length), 0.15, 0.95);
    lines.push({
      points: extractPointsFromEval(originX, originY, ev),
      feasible: true,
      weight: pyRound(normW, 3),
    });
  }

  // Up to 6 representative colliding samples so users see obstacle pruning directly.
  const maxInfeas = 6;
  const infeasCount = Math.min(maxInfeas, infeas.length);
  for (let j = 0; j < infeasCount; j++) {
    const idx =
      infeas.length <= maxInfeas
        ? j
        : Math.floor((j * infeas.length) / infeasCount);
    lines.push({
      points: extractPointsFromEval(originX, originY, infeas[idx]),
      feasible: false,
      weight: 0,
    });
  }
  return lines;
}

export interface NavController {
  readonly name: ControllerName;
  readonly horizon: number;
  readonly limits: ChassisLimits;
  reset(): void;
  computeAction(
    state: State2D,
    tS: number,
    refPath: ReferencePath,
    goal: readonly [number, number],
    obstacles: readonly Obstacle2D[],
    safetyMargin: number,
    targetSpeed: number,
    captureViz?: boolean,
  ): ControllerOutput;
}

export class MPPIController implements NavController {
  readonly name: ControllerName = 'mppi';
  readonly horizon: number;
  readonly limits: ChassisLimits;
  readonly seed: number;
  readonly batchSize: number;
  readonly temperature: number;
  readonly sigmaV: number;
  readonly sigmaW: number;
  readonly noiseCorr: number;
  readonly weights: CostWeights;
  private rng: PythonRandom;
  private warmSeq: Control2D[];

  constructor(
    horizon: number,
    limits: ChassisLimits,
    options: {
      readonly seed?: number;
      readonly batchSize?: number;
      readonly temperature?: number;
      readonly sigmaV?: number;
      readonly sigmaW?: number;
      readonly noiseCorr?: number;
      readonly weights?: CostWeights;
    } = {},
  ) {
    this.horizon = requirePositiveInt(horizon, 'horizon');
    this.limits = limits;
    this.seed = options.seed ?? 42;
    this.batchSize = requirePositiveInt(options.batchSize ?? 84, 'batch_size');
    this.temperature = requireFinite(options.temperature ?? 1.2, 'temperature');
    if (this.temperature <= 0.0) throw new Error('temperature must be > 0');
    this.sigmaV = requireFinite(options.sigmaV ?? 0.28, 'sigma_v');
    this.sigmaW = requireFinite(options.sigmaW ?? 0.9, 'sigma_w');
    this.noiseCorr = clamp(requireFinite(options.noiseCorr ?? 0.65, 'noise_corr'), 0.0, 0.95);
    this.weights = options.weights ?? DEFAULT_COST_WEIGHTS;
    this.rng = new PythonRandom(this.seed);
    this.warmSeq = Array.from({length: this.horizon}, () => ({v: 0.0, omega: 0.0}));
  }

  reset(): void {
    this.rng = new PythonRandom(this.seed);
    this.warmSeq = Array.from({length: this.horizon}, () => ({v: 0.0, omega: 0.0}));
  }

  computeAction(
    state: State2D,
    tS: number,
    refPath: ReferencePath,
    goal: readonly [number, number],
    obstacles: readonly Obstacle2D[],
    safetyMargin: number,
    targetSpeed: number,
    captureViz: boolean = false,
  ): ControllerOutput {
    if (!stateIsFinite(state) || !Number.isFinite(tS)) {
      return {
        control: {v: 0.0, omega: 0.0},
        status: STATUS_FAIL_CLOSED_INVALID_INPUT,
        feasibleCount: 0,
        totalSamples: 0,
        ess: 0.0,
        bestCost: Infinity,
        minClearanceM: -Infinity,
        bimodalFallback: false,
        failClosed: true,
        planViz: null,
      };
    }

    const refPoses = refPath.sampleHorizon(
      state.x,
      state.y,
      this.horizon,
      this.limits.dt,
      targetSpeed,
    );
    const candidates: Control2D[][] = [[...this.warmSeq]];
    const escapes = structuredEscapeBranches(
      state,
      goal,
      this.horizon,
      this.limits,
      targetSpeed,
    );
    for (let i = 0; i < escapes.length; i++) candidates.push(escapes[i]);
    const remaining = Math.max(0, this.batchSize - candidates.length);
    for (let i = 0; i < remaining; i++) {
      candidates.push(
        sampleColoredSequence(
          this.rng,
          this.warmSeq,
          this.sigmaV,
          this.sigmaW,
          this.noiseCorr,
        ),
      );
    }

    const obsSched = precomputeObstacleSchedule(
      obstacles,
      tS,
      this.limits.dt,
      this.horizon,
      this.limits.robotRadius,
    );
    const evals: RolloutEval[] = new Array(candidates.length);
    const feasibleEvals: RolloutEval[] = [];
    for (let i = 0; i < candidates.length; i++) {
      const ev = evaluateRollout(
        state,
        candidates[i],
        tS,
        refPoses,
        goal,
        obstacles,
        this.limits,
        safetyMargin,
        targetSpeed,
        this.weights,
        obsSched,
      );
      evals[i] = ev;
      if (ev.feasible) feasibleEvals.push(ev);
    }
    const feasibleCount = feasibleEvals.length;

    if (feasibleCount === 0) {
      const brake = safeDecelerateControl({v: state.v, omega: state.omega}, this.limits);
      this.warmSeq = Array.from({length: this.horizon}, () => ({v: 0.0, omega: 0.0}));
      let bestCost = Infinity;
      let maxClear = -Infinity;
      for (let i = 0; i < evals.length; i++) {
        if (evals[i].cost < bestCost) bestCost = evals[i].cost;
        if (evals[i].minClearanceM > maxClear) maxClear = evals[i].minClearanceM;
      }
      return {
        control: brake,
        status: STATUS_SAFE_STOP_NO_CORRIDOR,
        feasibleCount: 0,
        totalSamples: evals.length,
        ess: 0.0,
        bestCost,
        minClearanceM: maxClear,
        bimodalFallback: false,
        failClosed: true,
        planViz: captureViz
          ? {
              origin: [pyRound(state.x, 4), pyRound(state.y, 4)],
              bestTrajectory: [[pyRound(state.x, 4), pyRound(state.y, 4)]],
              blendedTrajectory: null,
              blendedFeasible: false,
              sampleTrajectories: selectRepresentativeSamples(state.x, state.y, evals),
              dynamicEnvelopes: buildDynamicEnvelopes(obstacles, tS, this.limits.dt, this.horizon),
            }
          : null,
      };
    }

    const feasCosts = feasibleEvals.map(ev => ev.cost);
    const {weights: wList, ess} = softmaxWeights(feasCosts, this.temperature);
    const blendedSeq: Control2D[] = new Array(this.horizon);
    for (let k = 0; k < this.horizon; k++) {
      let bv = 0.0;
      let bw = 0.0;
      for (let j = 0; j < feasibleEvals.length; j++) {
        bv += wList[j] * feasibleEvals[j].ctrlV[k];
        bw += wList[j] * feasibleEvals[j].ctrlW[k];
      }
      blendedSeq[k] = {v: bv, omega: bw};
    }

    const blendedEval = evaluateRollout(
      state,
      blendedSeq,
      tS,
      refPoses,
      goal,
      obstacles,
      this.limits,
      safetyMargin,
      targetSpeed,
      this.weights,
      obsSched,
    );
    let bestEval = feasibleEvals[0];
    for (let j = 1; j < feasibleEvals.length; j++) {
      if (feasibleEvals[j].cost < bestEval.cost) bestEval = feasibleEvals[j];
    }

    let bimodalFallback = false;
    let chosen = blendedEval;
    if (!blendedEval.feasible || blendedEval.cost > bestEval.cost + 5.0) {
      chosen = bestEval;
      bimodalFallback = !blendedEval.feasible;
    }

    const uCmd = projectControl(
      {v: chosen.ctrlV[0], omega: chosen.ctrlW[0]},
      {v: state.v, omega: state.omega},
      this.limits,
    );
    const nextWarm: Control2D[] = new Array(this.horizon);
    for (let k = 0; k < this.horizon - 1; k++) {
      nextWarm[k] = {v: chosen.ctrlV[k + 1], omega: chosen.ctrlW[k + 1]};
    }
    nextWarm[this.horizon - 1] = {
      v: chosen.ctrlV[this.horizon - 1],
      omega: chosen.ctrlW[this.horizon - 1],
    };
    this.warmSeq = nextWarm;

    const status: NavStatus =
      chosen.minClearanceM < safetyMargin ? STATUS_AVOIDING : STATUS_TRACKING;

    let planViz: StepPlanViz | null = null;
    if (captureViz) {
      const weightMap = new Map<RolloutEval, number>();
      for (let j = 0; j < feasibleEvals.length; j++) {
        weightMap.set(feasibleEvals[j], wList[j]);
      }
      planViz = {
        origin: [pyRound(state.x, 4), pyRound(state.y, 4)],
        bestTrajectory: extractPointsFromEval(state.x, state.y, chosen),
        blendedTrajectory: extractPointsFromEval(state.x, state.y, blendedEval),
        blendedFeasible: blendedEval.feasible,
        sampleTrajectories: selectRepresentativeSamples(state.x, state.y, evals, weightMap),
        dynamicEnvelopes: buildDynamicEnvelopes(obstacles, tS, this.limits.dt, this.horizon),
      };
    }

    return {
      control: uCmd,
      status,
      feasibleCount,
      totalSamples: evals.length,
      ess,
      bestCost: chosen.cost,
      minClearanceM: chosen.minClearanceM,
      bimodalFallback,
      failClosed: false,
      planViz,
    };
  }
}

export class CEMController implements NavController {
  readonly name: ControllerName = 'cem';
  readonly horizon: number;
  readonly limits: ChassisLimits;
  readonly seed: number;
  readonly batchSize: number;
  readonly iterations: number;
  readonly eliteCount: number;
  readonly alpha: number;
  readonly sigmaV: number;
  readonly sigmaW: number;
  readonly noiseCorr: number;
  readonly weights: CostWeights;
  private rng: PythonRandom;
  private warmSeq: Control2D[];

  constructor(
    horizon: number,
    limits: ChassisLimits,
    options: {
      readonly seed?: number;
      readonly batchSize?: number;
      readonly iterations?: number;
      readonly eliteFrac?: number;
      readonly alpha?: number;
      readonly sigmaV?: number;
      readonly sigmaW?: number;
      readonly noiseCorr?: number;
      readonly weights?: CostWeights;
    } = {},
  ) {
    this.horizon = requirePositiveInt(horizon, 'horizon');
    this.limits = limits;
    this.seed = options.seed ?? 42;
    this.batchSize = requirePositiveInt(options.batchSize ?? 64, 'batch_size');
    this.iterations = requirePositiveInt(options.iterations ?? 3, 'iterations');
    const ef = clamp(options.eliteFrac ?? 0.2, 0.05, 0.5);
    this.eliteCount = Math.max(2, pyRound(this.batchSize * ef, 0));
    this.alpha = clamp(requireFinite(options.alpha ?? 0.7, 'alpha'), 0.1, 1.0);
    this.sigmaV = requireFinite(options.sigmaV ?? 0.3, 'sigma_v');
    this.sigmaW = requireFinite(options.sigmaW ?? 0.95, 'sigma_w');
    this.noiseCorr = clamp(requireFinite(options.noiseCorr ?? 0.65, 'noise_corr'), 0.0, 0.95);
    this.weights = options.weights ?? DEFAULT_COST_WEIGHTS;
    this.rng = new PythonRandom(this.seed);
    this.warmSeq = Array.from({length: this.horizon}, () => ({v: 0.0, omega: 0.0}));
  }

  reset(): void {
    this.rng = new PythonRandom(this.seed);
    this.warmSeq = Array.from({length: this.horizon}, () => ({v: 0.0, omega: 0.0}));
  }

  computeAction(
    state: State2D,
    tS: number,
    refPath: ReferencePath,
    goal: readonly [number, number],
    obstacles: readonly Obstacle2D[],
    safetyMargin: number,
    targetSpeed: number,
    captureViz: boolean = false,
  ): ControllerOutput {
    if (!stateIsFinite(state) || !Number.isFinite(tS)) {
      return {
        control: {v: 0.0, omega: 0.0},
        status: STATUS_FAIL_CLOSED_INVALID_INPUT,
        feasibleCount: 0,
        totalSamples: 0,
        ess: 0.0,
        bestCost: Infinity,
        minClearanceM: -Infinity,
        bimodalFallback: false,
        failClosed: true,
        planViz: null,
      };
    }

    const refPoses = refPath.sampleHorizon(
      state.x,
      state.y,
      this.horizon,
      this.limits.dt,
      targetSpeed,
    );
    let mu: Control2D[] = [...this.warmSeq];
    const stdV = new Array<number>(this.horizon).fill(this.sigmaV);
    const stdW = new Array<number>(this.horizon).fill(this.sigmaW);
    let bestGlobal: RolloutEval | null = null;
    let lastFeasibleCount = 0;
    let totalSamples = 0;
    let lastEvals: RolloutEval[] = [];

    const obsSched = precomputeObstacleSchedule(
      obstacles,
      tS,
      this.limits.dt,
      this.horizon,
      this.limits.robotRadius,
    );
    const gain = Math.sqrt(Math.max(0.0, 1.0 - this.noiseCorr * this.noiseCorr));

    for (let it = 0; it < this.iterations; it++) {
      const candidates: Control2D[][] = [[...mu]];
      if (it === 0) {
        const escapes = structuredEscapeBranches(
          state,
          goal,
          this.horizon,
          this.limits,
          targetSpeed,
        );
        for (let i = 0; i < escapes.length; i++) candidates.push(escapes[i]);
      }
      const remaining = Math.max(0, this.batchSize - candidates.length);
      for (let i = 0; i < remaining; i++) {
        const seq: Control2D[] = new Array(this.horizon);
        let epsV = 0.0;
        let epsW = 0.0;
        for (let k = 0; k < this.horizon; k++) {
          epsV = this.noiseCorr * epsV + gain * stdV[k] * this.rng.gauss(0.0, 1.0);
          epsW = this.noiseCorr * epsW + gain * stdW[k] * this.rng.gauss(0.0, 1.0);
          seq[k] = {v: mu[k].v + epsV, omega: mu[k].omega + epsW};
        }
        candidates.push(seq);
      }

      const evals: RolloutEval[] = new Array(candidates.length);
      const feas: RolloutEval[] = [];
      for (let i = 0; i < candidates.length; i++) {
        const ev = evaluateRollout(
          state,
          candidates[i],
          tS,
          refPoses,
          goal,
          obstacles,
          this.limits,
          safetyMargin,
          targetSpeed,
          this.weights,
          obsSched,
        );
        evals[i] = ev;
        if (ev.feasible) feas.push(ev);
      }
      lastEvals = evals;
      totalSamples = evals.length;
      lastFeasibleCount = feas.length;

      const ranked = (feas.length > 0 ? [...feas] : [...evals]).sort((a, b) => a.cost - b.cost);
      const elites = ranked.slice(0, Math.min(this.eliteCount, ranked.length));
      if (feas.length > 0 && (bestGlobal === null || elites[0].cost < bestGlobal.cost)) {
        bestGlobal = elites[0];
      }

      const newMu: Control2D[] = new Array(this.horizon);
      const nElites = elites.length;
      for (let k = 0; k < this.horizon; k++) {
        let sumV = 0.0;
        let sumW = 0.0;
        for (let e = 0; e < nElites; e++) {
          sumV += elites[e].ctrlV[k];
          sumW += elites[e].ctrlW[k];
        }
        const mv = sumV / nElites;
        const mw = sumW / nElites;
        let varV = 0.0;
        let varW = 0.0;
        for (let e = 0; e < nElites; e++) {
          const dv = elites[e].ctrlV[k] - mv;
          const dw = elites[e].ctrlW[k] - mw;
          varV += dv * dv;
          varW += dw * dw;
        }
        newMu[k] = {
          v: this.alpha * mv + (1.0 - this.alpha) * mu[k].v,
          omega: this.alpha * mw + (1.0 - this.alpha) * mu[k].omega,
        };
        stdV[k] = clamp(Math.sqrt(varV / nElites), 0.06, this.sigmaV * 1.2);
        stdW[k] = clamp(Math.sqrt(varW / nElites), 0.12, this.sigmaW * 1.2);
      }
      mu = newMu;
    }

    if (bestGlobal === null) {
      const brake = safeDecelerateControl({v: state.v, omega: state.omega}, this.limits);
      this.warmSeq = Array.from({length: this.horizon}, () => ({v: 0.0, omega: 0.0}));
      return {
        control: brake,
        status: STATUS_SAFE_STOP_NO_CORRIDOR,
        feasibleCount: 0,
        totalSamples,
        ess: 0.0,
        bestCost: Infinity,
        minClearanceM: -Infinity,
        bimodalFallback: false,
        failClosed: true,
        planViz: captureViz
          ? {
              origin: [pyRound(state.x, 4), pyRound(state.y, 4)],
              bestTrajectory: [[pyRound(state.x, 4), pyRound(state.y, 4)]],
              blendedTrajectory: null,
              blendedFeasible: false,
              sampleTrajectories: selectRepresentativeSamples(state.x, state.y, lastEvals),
              dynamicEnvelopes: buildDynamicEnvelopes(obstacles, tS, this.limits.dt, this.horizon),
            }
          : null,
      };
    }

    const muEval = evaluateRollout(
      state,
      mu,
      tS,
      refPoses,
      goal,
      obstacles,
      this.limits,
      safetyMargin,
      targetSpeed,
      this.weights,
      obsSched,
    );
    let bimodalFallback = false;
    let chosen = muEval;
    if (!muEval.feasible || muEval.cost > bestGlobal.cost) {
      chosen = bestGlobal;
      bimodalFallback = !muEval.feasible;
    }

    const uCmd = projectControl(
      {v: chosen.ctrlV[0], omega: chosen.ctrlW[0]},
      {v: state.v, omega: state.omega},
      this.limits,
    );
    const nextWarm: Control2D[] = new Array(this.horizon);
    for (let k = 0; k < this.horizon - 1; k++) {
      nextWarm[k] = {v: chosen.ctrlV[k + 1], omega: chosen.ctrlW[k + 1]};
    }
    nextWarm[this.horizon - 1] = {
      v: chosen.ctrlV[this.horizon - 1],
      omega: chosen.ctrlW[this.horizon - 1],
    };
    this.warmSeq = nextWarm;
    const status: NavStatus =
      chosen.minClearanceM < safetyMargin ? STATUS_AVOIDING : STATUS_TRACKING;

    return {
      control: uCmd,
      status,
      feasibleCount: lastFeasibleCount,
      totalSamples,
      ess: Math.min(this.eliteCount, Math.max(1, lastFeasibleCount)),
      bestCost: chosen.cost,
      minClearanceM: chosen.minClearanceM,
      bimodalFallback,
      failClosed: false,
      planViz: captureViz
        ? {
            origin: [pyRound(state.x, 4), pyRound(state.y, 4)],
            bestTrajectory: extractPointsFromEval(state.x, state.y, chosen),
            blendedTrajectory: extractPointsFromEval(state.x, state.y, muEval),
            blendedFeasible: muEval.feasible,
            sampleTrajectories: selectRepresentativeSamples(state.x, state.y, lastEvals),
            dynamicEnvelopes: buildDynamicEnvelopes(obstacles, tS, this.limits.dt, this.horizon),
          }
        : null,
    };
  }
}

export class GreedyShortHorizonController implements NavController {
  readonly name: ControllerName = 'greedy';
  readonly horizon: number;
  readonly limits: ChassisLimits;
  readonly weights: CostWeights;

  constructor(
    horizon: number,
    limits: ChassisLimits,
    options: {readonly weights?: CostWeights} = {},
  ) {
    this.horizon = Math.min(requirePositiveInt(horizon, 'horizon'), 4);
    this.limits = limits;
    this.weights = options.weights ?? GREEDY_COST_WEIGHTS;
  }

  reset(): void {
    // Stateless grid search.
  }

  computeAction(
    state: State2D,
    tS: number,
    refPath: ReferencePath,
    goal: readonly [number, number],
    obstacles: readonly Obstacle2D[],
    safetyMargin: number,
    targetSpeed: number,
    captureViz: boolean = false,
  ): ControllerOutput {
    if (!stateIsFinite(state) || !Number.isFinite(tS)) {
      return {
        control: {v: 0.0, omega: 0.0},
        status: STATUS_FAIL_CLOSED_INVALID_INPUT,
        feasibleCount: 0,
        totalSamples: 0,
        ess: 0.0,
        bestCost: Infinity,
        minClearanceM: -Infinity,
        bimodalFallback: false,
        failClosed: true,
        planViz: null,
      };
    }

    const refPoses = refPath.sampleHorizon(
      state.x,
      state.y,
      this.horizon,
      this.limits.dt,
      targetSpeed,
    );
    const vGrid = [0.0, 0.35 * targetSpeed, 0.75 * targetSpeed, targetSpeed];
    const wMax = this.limits.omegaMax;
    const wGrid = [
      -wMax,
      -0.6 * wMax,
      -0.25 * wMax,
      0.0,
      0.25 * wMax,
      0.6 * wMax,
      wMax,
    ];
    const candidates: Control2D[][] = [];
    for (let vi = 0; vi < vGrid.length; vi++) {
      for (let wi = 0; wi < wGrid.length; wi++) {
        const seq: Control2D[] = new Array(this.horizon);
        for (let k = 0; k < this.horizon; k++) {
          seq[k] = {v: vGrid[vi], omega: wGrid[wi]};
        }
        candidates.push(seq);
      }
    }

    const obsSched = precomputeObstacleSchedule(
      obstacles,
      tS,
      this.limits.dt,
      this.horizon,
      this.limits.robotRadius,
    );
    const evals: RolloutEval[] = new Array(candidates.length);
    const feas: RolloutEval[] = [];
    for (let i = 0; i < candidates.length; i++) {
      const ev = evaluateRollout(
        state,
        candidates[i],
        tS,
        refPoses,
        goal,
        obstacles,
        this.limits,
        safetyMargin,
        targetSpeed,
        this.weights,
        obsSched,
      );
      evals[i] = ev;
      if (ev.feasible) feas.push(ev);
    }

    if (feas.length === 0) {
      const brake = safeDecelerateControl({v: state.v, omega: state.omega}, this.limits);
      let bestCost = Infinity;
      let maxClear = -Infinity;
      for (let i = 0; i < evals.length; i++) {
        if (evals[i].cost < bestCost) bestCost = evals[i].cost;
        if (evals[i].minClearanceM > maxClear) maxClear = evals[i].minClearanceM;
      }
      return {
        control: brake,
        status: STATUS_SAFE_STOP_NO_CORRIDOR,
        feasibleCount: 0,
        totalSamples: evals.length,
        ess: 0.0,
        bestCost,
        minClearanceM: maxClear,
        bimodalFallback: false,
        failClosed: true,
        planViz: captureViz
          ? {
              origin: [pyRound(state.x, 4), pyRound(state.y, 4)],
              bestTrajectory: [[pyRound(state.x, 4), pyRound(state.y, 4)]],
              blendedTrajectory: null,
              blendedFeasible: false,
              sampleTrajectories: selectRepresentativeSamples(state.x, state.y, evals),
              dynamicEnvelopes: buildDynamicEnvelopes(obstacles, tS, this.limits.dt, this.horizon),
            }
          : null,
      };
    }

    let best = feas[0];
    for (let i = 1; i < feas.length; i++) {
      if (feas[i].cost < best.cost) best = feas[i];
    }
    const uCmd = projectControl(
      {v: best.ctrlV[0], omega: best.ctrlW[0]},
      {v: state.v, omega: state.omega},
      this.limits,
    );
    const status: NavStatus =
      best.minClearanceM < safetyMargin ? STATUS_AVOIDING : STATUS_TRACKING;
    return {
      control: uCmd,
      status,
      feasibleCount: feas.length,
      totalSamples: evals.length,
      ess: 1.0,
      bestCost: best.cost,
      minClearanceM: best.minClearanceM,
      bimodalFallback: false,
      failClosed: false,
      planViz: captureViz
        ? {
            origin: [pyRound(state.x, 4), pyRound(state.y, 4)],
            bestTrajectory: extractPointsFromEval(state.x, state.y, best),
            blendedTrajectory: null,
            blendedFeasible: true,
            sampleTrajectories: selectRepresentativeSamples(state.x, state.y, evals),
            dynamicEnvelopes: buildDynamicEnvelopes(obstacles, tS, this.limits.dt, this.horizon),
          }
        : null,
    };
  }
}

export function buildController(
  name: ControllerName,
  horizon: number,
  limits: ChassisLimits,
  options: {
    readonly seed?: number;
    readonly temperature?: number;
    readonly batchSize?: number;
  } = {},
): NavController {
  const seed = options.seed ?? 42;
  const temperature = options.temperature ?? 1.2;
  if (name === 'mppi') {
    return new MPPIController(horizon, limits, {
      seed,
      batchSize: options.batchSize ?? 84,
      temperature,
    });
  }
  if (name === 'cem') {
    return new CEMController(horizon, limits, {
      seed,
      batchSize: options.batchSize ?? 64,
    });
  }
  if (name === 'greedy') {
    return new GreedyShortHorizonController(horizon, limits);
  }
  throw new Error(`Unknown controller ${String(name)}`);
}

function checkCorridorProgressStop(
  state: State2D,
  bestGoalDistSoFar: number,
  noProgressSteps: number,
  stagnationLimit: number,
): boolean {
  return (
    noProgressSteps >= stagnationLimit &&
    Math.abs(state.v) < 0.08 &&
    Math.hypot(state.v, state.omega) < 0.35 &&
    Number.isFinite(bestGoalDistSoFar)
  );
}

// ============================================================================
// Episode Runner & Trace Snapshots (controllers.py / run_sandbox.py)
// ============================================================================

export interface EpisodeTraceRow {
  readonly scenario: ExperimentName;
  readonly controller: ControllerName;
  readonly step: number;
  readonly t_s: number;
  readonly x: number;
  readonly y: number;
  readonly theta: number;
  readonly v: number;
  readonly omega: number;
  readonly a_lin: number;
  readonly a_ang: number;
  readonly min_clearance_m: number;
  readonly cte_m: number;
  readonly goal_dist_m: number;
  readonly status: NavStatus;
  readonly feasible_count: number;
  readonly total_samples: number;
  readonly ess: number;
  readonly bimodal_fallback: boolean;
  readonly obstacles: readonly ObstacleSnapshot[];
  readonly prev_v: number;
  readonly prev_omega: number;
  readonly v_left: number;
  readonly v_right: number;
  readonly planViz: StepPlanViz | null;
}

export interface EpisodeSummary {
  readonly scenario: ExperimentName;
  readonly controller: ControllerName;
  readonly seed: number;
  readonly horizon: number;
  readonly temperature: number | null;
  readonly obstacle_speed: number | null;
  readonly goal_reached: boolean;
  readonly collision_occurred: boolean;
  readonly safe_stop_triggered: boolean;
  readonly stalled: boolean;
  readonly fail_closed: boolean;
  readonly stop_reason: NavStatus;
  readonly steps: number;
  readonly path_length_m: number;
  readonly final_goal_dist_m: number;
  readonly mean_cte_m: number;
  readonly max_cte_m: number;
  readonly min_clearance_m: number;
  readonly final_speed_v: number;
  readonly final_speed_omega: number;
  readonly max_abs_v: number;
  readonly max_abs_omega: number;
  readonly max_lin_accel: number;
  readonly max_ang_accel: number;
  readonly limits_ok: boolean;
  readonly mean_ess: number;
  readonly mean_tv_lin: number;
  readonly mean_tv_omega: number;
  readonly bimodal_fallbacks: number;
}

export interface EpisodeResult {
  readonly summary: EpisodeSummary;
  readonly trace: readonly EpisodeTraceRow[];
  readonly states: readonly State2D[];
  readonly bimodalSteps: readonly number[];
}

export function runEpisode(
  scenario: ScenarioSpec,
  controllerName: ControllerName,
  options: {
    readonly seed?: number;
    readonly horizon?: number | null;
    readonly temperature?: number;
    readonly batchSize?: number;
    readonly maxSteps?: number;
    readonly captureViz?: boolean;
  } = {},
): EpisodeResult {
  const seed = options.seed ?? 42;
  const temperature = options.temperature ?? 1.2;
  const captureViz = options.captureViz ?? false;
  const h =
    options.horizon === undefined || options.horizon === null
      ? scenario.defaultHorizon
      : requirePositiveInt(options.horizon, 'horizon');
  const stepsLimit =
    options.maxSteps === undefined
      ? scenario.maxSteps
      : requirePositiveInt(options.maxSteps, 'max_steps');

  const refPath = new ReferencePath(scenario.waypoints);
  const ctrl = buildController(controllerName, h, scenario.limits, {
    seed,
    temperature,
    batchSize: options.batchSize,
  });
  ctrl.reset();

  let state = scenario.start;
  const states: State2D[] = [state];
  const trace: EpisodeTraceRow[] = [];
  const bimodalSteps: number[] = [];

  let goalReached = false;
  let collisionOccurred = false;
  let safeStopTriggered = false;
  let stalled = false;
  let failClosed = false;
  let stopReason: NavStatus = STATUS_MAX_STEPS;

  let minClearance = scenarioMinClearance(scenario, state.x, state.y, 0.0);
  const cteValues: number[] = [refPath.crossTrackError(state.x, state.y)];
  const essValues: number[] = [];
  const omegaDeltas: number[] = [];
  const linDeltas: number[] = [];
  let bimodalFallbacks = 0;
  let pathLength = 0.0;

  let bestGoalDist = scenarioDistanceToGoal(scenario, state.x, state.y);
  let noProgressSteps = 0;
  const stagnationLimit = scenario.expectReachable ? 38 : 18;
  const dt = scenario.limits.dt;

  const [vl0, vr0] = computeWheelSpeeds(
    {v: state.v, omega: state.omega},
    scenario.limits.wheelbase,
  );
  trace.push({
    scenario: scenario.name,
    controller: controllerName,
    step: 0,
    t_s: 0.0,
    x: pyRound(state.x, 5),
    y: pyRound(state.y, 5),
    theta: pyRound(state.theta, 5),
    v: pyRound(state.v, 5),
    omega: pyRound(state.omega, 5),
    a_lin: 0.0,
    a_ang: 0.0,
    min_clearance_m: pyRound(minClearance, 5),
    cte_m: pyRound(cteValues[0], 5),
    goal_dist_m: pyRound(bestGoalDist, 5),
    status: STATUS_TRACKING,
    feasible_count: 0,
    total_samples: 0,
    ess: 0.0,
    bimodal_fallback: false,
    obstacles: scenarioObstaclePositions(scenario, 0.0),
    prev_v: pyRound(state.v, 5),
    prev_omega: pyRound(state.omega, 5),
    v_left: pyRound(vl0, 5),
    v_right: pyRound(vr0, 5),
    planViz: null,
  });

  for (let step = 1; step <= stepsLimit; step++) {
    const tPrev = (step - 1) * dt;
    const goalDistNow = scenarioDistanceToGoal(scenario, state.x, state.y);
    if (goalDistNow <= scenario.goalTolerance) {
      goalReached = true;
      stopReason = STATUS_GOAL_REACHED;
      break;
    }

    const out = ctrl.computeAction(
      state,
      tPrev,
      refPath,
      scenario.goal,
      scenario.obstacles,
      scenario.safetyMargin,
      scenario.targetSpeed,
      captureViz,
    );
    essValues.push(out.ess);
    if (out.bimodalFallback) {
      bimodalFallbacks += 1;
      bimodalSteps.push(step);
    }

    if (out.failClosed) {
      failClosed = true;
      safeStopTriggered = true;
      stopReason = out.status;
      const prevState = state;
      state = stepUnicycle(state, out.control, scenario.limits);
      states.push(state);
      const stepClear = scenarioMinClearance(scenario, state.x, state.y, step * dt);
      minClearance = Math.min(minClearance, stepClear);
      if (stepClear <= 0.0) collisionOccurred = true;
      const [vl, vr] = computeWheelSpeeds(
        {v: state.v, omega: state.omega},
        scenario.limits.wheelbase,
      );
      trace.push({
        scenario: scenario.name,
        controller: controllerName,
        step,
        t_s: pyRound(step * dt, 4),
        x: pyRound(state.x, 5),
        y: pyRound(state.y, 5),
        theta: pyRound(state.theta, 5),
        v: pyRound(state.v, 5),
        omega: pyRound(state.omega, 5),
        a_lin: pyRound((state.v - prevState.v) / dt, 5),
        a_ang: pyRound((state.omega - prevState.omega) / dt, 5),
        min_clearance_m: pyRound(stepClear, 5),
        cte_m: pyRound(refPath.crossTrackError(state.x, state.y), 5),
        goal_dist_m: pyRound(scenarioDistanceToGoal(scenario, state.x, state.y), 5),
        status: out.status,
        feasible_count: out.feasibleCount,
        total_samples: out.totalSamples,
        ess: pyRound(out.ess, 4),
        bimodal_fallback: out.bimodalFallback,
        obstacles: scenarioObstaclePositions(scenario, step * dt),
        prev_v: pyRound(prevState.v, 5),
        prev_omega: pyRound(prevState.omega, 5),
        v_left: pyRound(vl, 5),
        v_right: pyRound(vr, 5),
        planViz: out.planViz,
      });
      break;
    }

    const prevState = state;
    if (checkCorridorProgressStop(state, bestGoalDist, noProgressSteps, stagnationLimit)) {
      let cmd: Control2D;
      if (!scenario.expectReachable) {
        safeStopTriggered = true;
        failClosed = true;
        stopReason = STATUS_SAFE_STOP_NO_CORRIDOR;
        cmd = safeDecelerateControl({v: state.v, omega: state.omega}, scenario.limits);
      } else {
        stalled = true;
        stopReason = STATUS_STALLED_LOCAL_MIN;
        cmd = safeDecelerateControl({v: state.v, omega: state.omega}, scenario.limits);
      }
      state = stepUnicycle(state, cmd, scenario.limits);
      states.push(state);
      const stepClear = scenarioMinClearance(scenario, state.x, state.y, step * dt);
      minClearance = Math.min(minClearance, stepClear);
      if (stepClear <= 0.0) collisionOccurred = true;
      const [vlFirst, vrFirst] = computeWheelSpeeds(
        {v: state.v, omega: state.omega},
        scenario.limits.wheelbase,
      );
      trace.push({
        scenario: scenario.name,
        controller: controllerName,
        step: states.length - 1,
        t_s: pyRound(step * dt, 4),
        x: pyRound(state.x, 5),
        y: pyRound(state.y, 5),
        theta: pyRound(state.theta, 5),
        v: pyRound(state.v, 5),
        omega: pyRound(state.omega, 5),
        a_lin: pyRound((state.v - prevState.v) / dt, 5),
        a_ang: pyRound((state.omega - prevState.omega) / dt, 5),
        min_clearance_m: pyRound(stepClear, 5),
        cte_m: pyRound(refPath.crossTrackError(state.x, state.y), 5),
        goal_dist_m: pyRound(scenarioDistanceToGoal(scenario, state.x, state.y), 5),
        status: stopReason,
        feasible_count: out.feasibleCount,
        total_samples: out.totalSamples,
        ess: pyRound(out.ess, 4),
        bimodal_fallback: out.bimodalFallback,
        obstacles: scenarioObstaclePositions(scenario, step * dt),
        prev_v: pyRound(prevState.v, 5),
        prev_omega: pyRound(prevState.omega, 5),
        v_left: pyRound(vlFirst, 5),
        v_right: pyRound(vrFirst, 5),
        planViz: out.planViz,
      });

      // Brake smoothly to exact standstill (0, 0) while preserving contiguous step numbers.
      while (Math.abs(state.v) > 1e-9 || Math.abs(state.omega) > 1e-9) {
        const stepPrev = state;
        const brake = safeDecelerateControl({v: state.v, omega: state.omega}, scenario.limits);
        state = stepUnicycle(state, brake, scenario.limits);
        states.push(state);
        const tBrake = (states.length - 1) * dt;
        const cBrake = scenarioMinClearance(scenario, state.x, state.y, tBrake);
        minClearance = Math.min(minClearance, cBrake);
        if (cBrake <= 0.0) collisionOccurred = true;
        const [vlB, vrB] = computeWheelSpeeds(
          {v: state.v, omega: state.omega},
          scenario.limits.wheelbase,
        );
        trace.push({
          scenario: scenario.name,
          controller: controllerName,
          step: states.length - 1,
          t_s: pyRound(tBrake, 4),
          x: pyRound(state.x, 5),
          y: pyRound(state.y, 5),
          theta: pyRound(state.theta, 5),
          v: pyRound(state.v, 5),
          omega: pyRound(state.omega, 5),
          a_lin: pyRound((state.v - stepPrev.v) / dt, 5),
          a_ang: pyRound((state.omega - stepPrev.omega) / dt, 5),
          min_clearance_m: pyRound(cBrake, 5),
          cte_m: pyRound(refPath.crossTrackError(state.x, state.y), 5),
          goal_dist_m: pyRound(scenarioDistanceToGoal(scenario, state.x, state.y), 5),
          status: stopReason,
          feasible_count: out.feasibleCount,
          total_samples: out.totalSamples,
          ess: pyRound(out.ess, 4),
          bimodal_fallback: out.bimodalFallback,
          obstacles: scenarioObstaclePositions(scenario, tBrake),
          prev_v: pyRound(stepPrev.v, 5),
          prev_omega: pyRound(stepPrev.omega, 5),
          v_left: pyRound(vlB, 5),
          v_right: pyRound(vrB, 5),
          planViz: null,
        });
      }
      const last = trace[trace.length - 1];
      trace[trace.length - 1] = {...last, status: stopReason};
      break;
    }

    state = stepUnicycle(state, out.control, scenario.limits);
    states.push(state);
    pathLength += Math.hypot(state.x - prevState.x, state.y - prevState.y);
    linDeltas.push(Math.abs(state.v - prevState.v));
    omegaDeltas.push(Math.abs(state.omega - prevState.omega));

    const tNow = step * dt;
    const stepClear = scenarioMinClearance(scenario, state.x, state.y, tNow);
    minClearance = Math.min(minClearance, stepClear);
    if (stepClear <= 0.0) collisionOccurred = true;

    const cte = refPath.crossTrackError(state.x, state.y);
    cteValues.push(cte);
    const goalDist = scenarioDistanceToGoal(scenario, state.x, state.y);
    if (goalDist < bestGoalDist - 0.03) {
      bestGoalDist = goalDist;
      noProgressSteps = 0;
    } else {
      noProgressSteps += 1;
    }

    const reachedHere = goalDist <= scenario.goalTolerance;
    const rowStatus: NavStatus = reachedHere ? STATUS_GOAL_REACHED : out.status;
    const [vl, vr] = computeWheelSpeeds(
      {v: state.v, omega: state.omega},
      scenario.limits.wheelbase,
    );
    trace.push({
      scenario: scenario.name,
      controller: controllerName,
      step,
      t_s: pyRound(tNow, 4),
      x: pyRound(state.x, 5),
      y: pyRound(state.y, 5),
      theta: pyRound(state.theta, 5),
      v: pyRound(state.v, 5),
      omega: pyRound(state.omega, 5),
      a_lin: pyRound((state.v - prevState.v) / dt, 5),
      a_ang: pyRound((state.omega - prevState.omega) / dt, 5),
      min_clearance_m: pyRound(stepClear, 5),
      cte_m: pyRound(cte, 5),
      goal_dist_m: pyRound(goalDist, 5),
      status: rowStatus,
      feasible_count: out.feasibleCount,
      total_samples: out.totalSamples,
      ess: pyRound(out.ess, 4),
      bimodal_fallback: out.bimodalFallback,
      obstacles: scenarioObstaclePositions(scenario, tNow),
      prev_v: pyRound(prevState.v, 5),
      prev_omega: pyRound(prevState.omega, 5),
      v_left: pyRound(vl, 5),
      v_right: pyRound(vr, 5),
      planViz: out.planViz,
    });

    if (reachedHere) {
      goalReached = true;
      stopReason = STATUS_GOAL_REACHED;
      break;
    }
  }

  const {ok: limitsOk, stats} = checkLimitsInvariant(states, scenario.limits);
  const meanCte =
    cteValues.length > 0
      ? cteValues.reduce((a, b) => a + b, 0) / cteValues.length
      : 0.0;
  let maxCte = 0.0;
  for (let i = 0; i < cteValues.length; i++) {
    if (cteValues[i] > maxCte) maxCte = cteValues[i];
  }
  const meanEss =
    essValues.length > 0
      ? essValues.reduce((a, b) => a + b, 0) / essValues.length
      : 0.0;
  const tvOmega =
    omegaDeltas.length > 0
      ? omegaDeltas.reduce((a, b) => a + b, 0) / omegaDeltas.length
      : 0.0;
  const tvLin =
    linDeltas.length > 0
      ? linDeltas.reduce((a, b) => a + b, 0) / linDeltas.length
      : 0.0;
  const finalGoalDist = scenarioDistanceToGoal(scenario, state.x, state.y);
  let dynSpeed = 0.0;
  for (let i = 0; i < scenario.obstacles.length; i++) {
    const obs = scenario.obstacles[i];
    if (obs.obstacleId === 'mover_cross') {
      dynSpeed = Math.hypot(obs.vx, obs.vy);
    }
  }

  const summary: EpisodeSummary = {
    scenario: scenario.name,
    controller: controllerName,
    seed,
    horizon: ctrl.horizon,
    temperature: controllerName === 'mppi' ? pyRound(temperature, 4) : null,
    obstacle_speed:
      scenario.name === 'dynamic_obstacle' ? pyRound(dynSpeed, 4) : null,
    goal_reached: goalReached,
    collision_occurred: collisionOccurred,
    safe_stop_triggered: safeStopTriggered,
    stalled,
    fail_closed: failClosed,
    stop_reason: stopReason,
    steps: states.length - 1,
    path_length_m: pyRound(pathLength, 4),
    final_goal_dist_m: pyRound(finalGoalDist, 4),
    mean_cte_m: pyRound(meanCte, 4),
    max_cte_m: pyRound(maxCte, 4),
    min_clearance_m: pyRound(minClearance, 4),
    final_speed_v: pyRound(state.v, 5),
    final_speed_omega: pyRound(state.omega, 5),
    max_abs_v: pyRound(stats.max_abs_v, 4),
    max_abs_omega: pyRound(stats.max_abs_omega, 4),
    max_lin_accel: pyRound(stats.max_lin_accel, 4),
    max_ang_accel: pyRound(stats.max_ang_accel, 4),
    limits_ok: limitsOk,
    mean_ess: pyRound(meanEss, 3),
    mean_tv_lin: pyRound(tvLin, 4),
    mean_tv_omega: pyRound(tvOmega, 4),
    bimodal_fallbacks: bimodalFallbacks,
  };

  return {summary, trace, states, bimodalSteps};
}

export interface BenchmarkReport {
  readonly disclaimer: string;
  readonly seed: number;
  readonly episodes: readonly EpisodeSummary[];
  readonly ablations: {
    readonly horizon_sweep_short_horizon_trap: readonly EpisodeSummary[];
    readonly temperature_sweep_nominal_track: readonly EpisodeSummary[];
    readonly obstacle_speed_sweep_dynamic_obstacle: readonly EpisodeSummary[];
  };
}

export function runBenchmark(
  options: {
    readonly seed?: number;
    readonly horizon?: number | null;
    readonly temperature?: number;
    readonly obstacleSpeed?: number | null;
  } = {},
): BenchmarkReport {
  const seed = options.seed ?? 42;
  const horizon = options.horizon ?? null;
  const temperature = options.temperature ?? 1.2;
  const obstacleSpeed = options.obstacleSpeed ?? null;

  const episodes: EpisodeSummary[] = [];
  for (const expName of EXPERIMENT_NAMES) {
    const sc = getScenario(expName, {obstacleSpeed});
    for (const ctrlName of CONTROLLER_NAMES) {
      episodes.push(runEpisode(sc, ctrlName, {seed, horizon, temperature}).summary);
    }
  }

  const trapSc = getScenario('short_horizon_trap');
  const nomSc = getScenario('nominal_track');
  return {
    disclaimer: TEACHING_DISCLAIMER,
    seed,
    episodes,
    ablations: {
      horizon_sweep_short_horizon_trap: [4, 8, 14, 22, 28].map(
        h => runEpisode(trapSc, 'mppi', {seed, horizon: h, temperature}).summary,
      ),
      temperature_sweep_nominal_track: [0.15, 0.6, 1.5, 5.0, 20.0].map(
        lam => runEpisode(nomSc, 'mppi', {seed, horizon, temperature: lam}).summary,
      ),
      obstacle_speed_sweep_dynamic_obstacle: [0.0, 0.25, 0.32, 0.45].map(
        spd =>
          runEpisode(getScenario('dynamic_obstacle', {obstacleSpeed: spd}), 'mppi', {
            seed,
            horizon,
            temperature,
          }).summary,
      ),
    },
  };
}

// ============================================================================
// Playground Snapshot Orchestration & Fail-Closed Guard Probes
// ============================================================================

export interface PlaygroundParams {
  readonly scenario: ExperimentName;
  readonly controller: ControllerName;
  readonly horizon: number;
  readonly temperature: number;
  readonly obstacleSpeed: number;
  readonly showGreedyOverlay: boolean;
}

export function createPresetParams(scenario: ExperimentName): PlaygroundParams {
  const sc = getScenario(scenario);
  return {
    scenario,
    controller: 'mppi',
    horizon: sc.defaultHorizon,
    temperature: 1.2,
    obstacleSpeed: 0.32,
    showGreedyOverlay: true,
  };
}

export interface FailClosedProbeResult {
  readonly nanInputStatus: NavStatus;
  readonly nanInputControl: Control2D;
  readonly zeroCorridorStatus: NavStatus;
  readonly zeroCorridorControl: Control2D;
  readonly zeroCorridorFromV: number;
  readonly zeroCorridorFromOmega: number;
}

export function runFailClosedProbes(
  controllerName: ControllerName,
  horizon: number,
  limits: ChassisLimits,
): FailClosedProbeResult {
  const sc = getScenario('nominal_track');
  const rp = new ReferencePath(sc.waypoints);
  const ctrl = buildController(controllerName, horizon, limits, {seed: 42});

  const nanState: State2D = {x: Number.NaN, y: 0.0, theta: 0.0, v: 0.0, omega: 0.0};
  const nanOut = ctrl.computeAction(
    nanState,
    0.0,
    rp,
    sc.goal,
    [],
    sc.safetyMargin,
    sc.targetSpeed,
    false,
  );

  const moving = createState2D(0.0, 0.0, 0.0, 0.5, 0.4);
  const blanket = [createObstacle2D('blanket', 0.0, 0.0, 2.0)];
  const zcOut = ctrl.computeAction(
    moving,
    0.0,
    rp,
    sc.goal,
    blanket,
    sc.safetyMargin,
    sc.targetSpeed,
    false,
  );

  return {
    nanInputStatus: nanOut.status,
    nanInputControl: nanOut.control,
    zeroCorridorStatus: zcOut.status,
    zeroCorridorControl: zcOut.control,
    zeroCorridorFromV: moving.v,
    zeroCorridorFromOmega: moving.omega,
  };
}

export interface PlaygroundSnapshot {
  readonly scenario: ScenarioSpec;
  readonly activeEpisode: EpisodeResult;
  readonly greedyOverlayPath: readonly (readonly [number, number])[];
  readonly greedySummary: EpisodeSummary;
  readonly comparisonByController: Readonly<Record<ControllerName, EpisodeSummary>>;
  readonly failClosedProbes: FailClosedProbeResult;
}

export function evaluatePlaygroundSnapshot(params: PlaygroundParams): PlaygroundSnapshot {
  const scenario = getScenario(params.scenario, {
    obstacleSpeed: params.scenario === 'dynamic_obstacle' ? params.obstacleSpeed : null,
  });

  const activeEpisode = runEpisode(scenario, params.controller, {
    seed: 42,
    horizon: params.horizon,
    temperature: params.temperature,
    captureViz: true,
  });

  const summaries: Partial<Record<ControllerName, EpisodeSummary>> = {
    [params.controller]: activeEpisode.summary,
  };
  let greedyEpisode: EpisodeResult | null =
    params.controller === 'greedy' ? activeEpisode : null;

  for (const ctrlName of CONTROLLER_NAMES) {
    if (ctrlName === params.controller) continue;
    const ep = runEpisode(scenario, ctrlName, {
      seed: 42,
      horizon: params.horizon,
      temperature: params.temperature,
      captureViz: false,
    });
    summaries[ctrlName] = ep.summary;
    if (ctrlName === 'greedy') {
      greedyEpisode = ep;
    }
  }

  const greedyRes = greedyEpisode!;
  const greedyOverlayPath: Array<readonly [number, number]> = greedyRes.trace.map(row => [
    row.x,
    row.y,
  ]);

  const failClosedProbes = runFailClosedProbes(
    params.controller,
    params.horizon,
    scenario.limits,
  );

  return {
    scenario,
    activeEpisode,
    greedyOverlayPath,
    greedySummary: greedyRes.summary,
    comparisonByController: summaries as Record<ControllerName, EpisodeSummary>,
    failClosedProbes,
  };
}
