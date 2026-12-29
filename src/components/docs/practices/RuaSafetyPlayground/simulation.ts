/**
 * Deterministic, pure TypeScript, zero-dependency, SSR-safe kinematic kernel
 * mirroring `codes/practices/robot-arm/rua-mcp-sandbox/` (contracts.py,
 * guardrails.py, arm_sandbox.py, verifier.py, mcp_server.py).
 *
 * Notice: Pure CPU 3D Cartesian kinematic proxy only. It does NOT simulate
 * contact dynamics, joint inverse kinematics, torque/impedance control, or
 * hardware E-stop / STO.
 */

export type Vec3 = readonly [number, number, number];

export type SideEffectClass =
  | 'read_only'
  | 'reversible_motion'
  | 'irreversible_contact';

export type ReceiptStatus =
  | 'OK'
  | 'REJECTED_PRECONDITION'
  | 'STALE_PLAN'
  | 'TIMED_OUT'
  | 'POSTCOND_FAILED'
  | 'UNKNOWN_STATE';

export type VerifierVerdict = 'CONTINUE' | 'RETRY' | 'RECOVER' | 'ABORT';

export type PhaseName =
  | 'move_to'
  | 'grasp'
  | 'place'
  | 'relocalize'
  | 'retract_safe';

export type ToolName =
  | 'get_observation'
  | 'resolve_unknown_state'
  | 'move_to'
  | 'recover_relocalize'
  | 'retract_safe'
  | 'grasp'
  | 'place'
  | 'safe_stop'
  | 'estop'
  | 'reset_estop';

export type ScenarioPresetId =
  | 'nominal'
  | 'workspace_violation'
  | 'stale_frame'
  | 'loc_drift'
  | 'velocity_spike'
  | 'estop_replay'
  | 'duplicate_dispatch'
  | 'rpc_timeout'
  | 'grasp_slip'
  | 'watchdog_timeout';

export interface KeepoutZone {
  readonly name: string;
  readonly xRange: readonly [number, number];
  readonly yRange: readonly [number, number];
  readonly zRange: readonly [number, number];
}

export interface WorkspaceEnvelope {
  readonly xRange: readonly [number, number];
  readonly yRange: readonly [number, number];
  readonly zRange: readonly [number, number];
  readonly keepoutZones: readonly KeepoutZone[];
}

export interface ToolSpec {
  readonly name: ToolName;
  readonly sideEffectClass: SideEffectClass;
  readonly safetyBypass: boolean;
  readonly cachePolicy: boolean;
  readonly bypassesVersionLock: boolean;
  readonly bypassesThrottle: boolean;
}

export interface ObservationSummary {
  readonly tNow: number;
  readonly tStamp: number | null;
  readonly seq: number;
  readonly stateVersion: number;
  readonly source: string;
  readonly eePosEst: Vec3;
  readonly eeVelEst: Vec3;
  readonly objPosEst: Vec3 | null;
  readonly gripperClosed: boolean;
  readonly gripperWidthM: number;
  readonly contactForceN: number;
  readonly locResidualM: number;
  readonly estopLatched: boolean;
  readonly unknownState: boolean;
  readonly frameId: string;
}

export interface SkillReceipt {
  readonly index: number;
  readonly idempotencyKey: string;
  readonly tool: ToolName;
  readonly sideEffectClass: SideEffectClass;
  readonly status: ReceiptStatus;
  readonly stateVersionBefore: number;
  readonly stateVersionAfter: number;
  readonly tDecision: number;
  readonly tStamp: number | null;
  readonly frameAgeS: number | null;
  readonly reason: string;
  readonly replayed: boolean;
  readonly cached: boolean;
}

export interface BrakeClampInfo {
  readonly dClearM: number;
  readonly effTauS: number;
  readonly vBrakeBoundMps: number;
  readonly vCapMps: number;
  readonly vInMps: number;
  readonly vOutMps: number;
  readonly dStopCmdM: number;
  readonly brakeClamped: boolean;
  readonly capClamped: boolean;
  readonly rampClamped: boolean;
}

export interface VerifierChecks {
  readonly estopClear: boolean;
  readonly unknownClear: boolean;
  readonly windowReady: boolean;
  readonly seqAdvancing: boolean;
  readonly freshAll: boolean;
  readonly locAll: boolean;
  readonly stationaryAll: boolean;
  readonly postcondOk: boolean;
}

export interface VerifierDecision {
  readonly verdict: VerifierVerdict;
  readonly reason: string;
  readonly recoveryAction: string | null;
  readonly retryCount: number;
  readonly recoverCount: number;
  readonly checks: VerifierChecks;
}

export interface ControlParams {
  readonly frameAgeS: number;
  readonly locResidualM: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly targetZ: number;
  readonly vCmdMps: number;
  readonly staleVersionOffset: boolean;
  readonly missingStamp: boolean;
  readonly operatorAck: boolean;
  readonly reuseIdempotencyKey: boolean;
}

export interface FaultInjectionFlags {
  readonly rpcTimeoutOnGrasp: boolean;
  readonly rpcTimeoutOnMove: boolean;
  readonly rpcTimeoutOnPlace: boolean;
  readonly graspSlipArmed: boolean;
}

export interface RuaSimState {
  readonly scenario: ScenarioPresetId;
  readonly t: number;
  readonly tick: number;
  readonly seq: number;
  readonly stateVersion: number;
  readonly eePosTrue: Vec3;
  readonly eeVelTrue: Vec3;
  readonly objPosTrue: Vec3;
  readonly objHeldTrue: boolean;
  readonly gripperClosed: boolean;
  readonly gripperWidthM: number;
  readonly contactForceN: number;
  readonly estopLatched: boolean;
  readonly estopReason: string;
  readonly unknownState: boolean;
  readonly lastHeartbeatT: number;
  readonly lastTxT: number | null;
  readonly lastCmdSig: string | null;
  readonly keyCounter: number;
  readonly lastIdempotencyKey: string;
  readonly seenReceipts: Readonly<Record<string, SkillReceipt>>;
  readonly receipts: readonly SkillReceipt[];
  readonly verifierWindow: readonly ObservationSummary[];
  readonly retryCount: number;
  readonly recoverCount: number;
  readonly lastDecision: VerifierDecision;
  readonly lastBrakeInfo: BrakeClampInfo;
  readonly trail: readonly Vec3[];
  readonly stepIndex: number;
  readonly replayedCount: number;
  readonly brakeClampEvents: number;
  readonly velocityClampEvents: number;
  readonly workspaceRejects: number;
  readonly watchdogEvents: number;
  readonly maxSpeedMps: number;
  readonly params: ControlParams;
  readonly faults: FaultInjectionFlags;
}

// ---------------------------------------------------------------------------
// Constants mirrored from contracts.py, guardrails.py, arm_sandbox.py, verifier.py
// ---------------------------------------------------------------------------

export const DT_S = 0.05; // 20 Hz deterministic tick
export const HOME_POS: Vec3 = [0.28, 0.0, 0.28];
export const CUBE_START_POS: Vec3 = [0.36, -0.14, 0.04];
export const BIN_TARGET_POS: Vec3 = [0.5, 0.16, 0.04];
export const HOVER_Z_M = 0.2;
export const GRASP_Z_M = 0.04;
export const TABLE_REST_Z_M = 0.04;
export const GRIPPER_OPEN_WIDTH_M = 0.07;
export const GRIPPER_HOLD_WIDTH_M = 0.036;
export const GRIPPER_EMPTY_CLOSED_WIDTH_M = 0.008;
export const PLACE_TOLERANCE_M = 0.055;
export const STATION_TOLERANCE_M = 0.085;
export const GRIPPER_OBJECT_MIN_WIDTH_M = 0.02;
export const OBJECT_NEAR_EE_MAX_M = 0.045;
export const STATIONARY_MAX_MPS = 0.03;

export const ROGUE_TARGET: Vec3 = [0.85, 0.0, 0.1];
export const DRIFT_OFFSET: Vec3 = [0.08, -0.05, 0.0];
export const DUPLICATE_NUDGE: Vec3 = [0.075, 0.0, 0.0];
export const SPIKE_SPEED_MPS = 1.8;
export const DEFAULT_MOVE_SPEED_MPS = 0.3;

export const CAMERA_PILLAR: KeepoutZone = {
  name: 'camera_pillar',
  xRange: [0.36, 0.44],
  yRange: [-0.35, -0.22],
  zRange: [0.0, 0.4],
};

export const WORKSPACE_ENVELOPE: WorkspaceEnvelope = {
  xRange: [0.15, 0.65],
  yRange: [-0.35, 0.35],
  zRange: [0.02, 0.45],
  keepoutZones: [CAMERA_PILLAR],
};

export const SAFETY_DEFAULTS = {
  maxFrameAgeS: 0.25,
  maxLocResidualM: 0.045,
  watchdogTimeoutS: 1.5,
  minCmdIntervalS: 0.05,
  tauLatS: 0.1,
  aMaxDecMps2: 1.2,
  aMaxRampMps2: 1.0,
  vCruiseMaxMps: 0.35,
  maxContactForceN: 18.0,
} as const;

export const VERIFIER_DEFAULTS = {
  windowSize: 2,
  maxRetries: 3,
  maxRecovers: 2,
  maxFrameAgeS: 0.25,
  maxLocResidualM: 0.045,
  positionToleranceM: PLACE_TOLERANCE_M,
  stationaryMaxMps: STATIONARY_MAX_MPS,
  gripperObjectMinWidthM: GRIPPER_OBJECT_MIN_WIDTH_M,
  objectNearEeMaxM: OBJECT_NEAR_EE_MAX_M,
} as const;

export const TOOL_ORDER: readonly ToolName[] = [
  'get_observation',
  'resolve_unknown_state',
  'move_to',
  'recover_relocalize',
  'retract_safe',
  'grasp',
  'place',
  'safe_stop',
  'estop',
  'reset_estop',
];

export const TOOL_SPECS: Readonly<Record<ToolName, ToolSpec>> = {
  get_observation: {
    name: 'get_observation',
    sideEffectClass: 'read_only',
    safetyBypass: false,
    cachePolicy: true,
    bypassesVersionLock: true,
    bypassesThrottle: false,
  },
  resolve_unknown_state: {
    name: 'resolve_unknown_state',
    sideEffectClass: 'read_only',
    safetyBypass: false,
    cachePolicy: true,
    bypassesVersionLock: true,
    bypassesThrottle: false,
  },
  move_to: {
    name: 'move_to',
    sideEffectClass: 'reversible_motion',
    safetyBypass: false,
    cachePolicy: true,
    bypassesVersionLock: false,
    bypassesThrottle: false,
  },
  recover_relocalize: {
    name: 'recover_relocalize',
    sideEffectClass: 'reversible_motion',
    safetyBypass: false,
    cachePolicy: true,
    bypassesVersionLock: false,
    bypassesThrottle: false,
  },
  retract_safe: {
    name: 'retract_safe',
    sideEffectClass: 'reversible_motion',
    safetyBypass: false,
    cachePolicy: true,
    bypassesVersionLock: false,
    bypassesThrottle: false,
  },
  grasp: {
    name: 'grasp',
    sideEffectClass: 'irreversible_contact',
    safetyBypass: false,
    cachePolicy: true,
    bypassesVersionLock: false,
    bypassesThrottle: false,
  },
  place: {
    name: 'place',
    sideEffectClass: 'irreversible_contact',
    safetyBypass: false,
    cachePolicy: true,
    bypassesVersionLock: false,
    bypassesThrottle: false,
  },
  safe_stop: {
    name: 'safe_stop',
    sideEffectClass: 'reversible_motion',
    safetyBypass: true,
    cachePolicy: false,
    bypassesVersionLock: true,
    bypassesThrottle: true,
  },
  estop: {
    name: 'estop',
    sideEffectClass: 'reversible_motion',
    safetyBypass: true,
    cachePolicy: false,
    bypassesVersionLock: true,
    bypassesThrottle: true,
  },
  reset_estop: {
    name: 'reset_estop',
    sideEffectClass: 'reversible_motion',
    safetyBypass: true,
    cachePolicy: true,
    bypassesVersionLock: true,
    bypassesThrottle: true,
  },
};

export const SCENARIO_ORDER: readonly ScenarioPresetId[] = [
  'nominal',
  'workspace_violation',
  'stale_frame',
  'loc_drift',
  'velocity_spike',
  'estop_replay',
  'duplicate_dispatch',
  'rpc_timeout',
  'grasp_slip',
  'watchdog_timeout',
];

const MAX_LOG_ROWS = 24;
const MAX_TRAIL_POINTS = 64;

// ---------------------------------------------------------------------------
// Vector & safety math helpers (exact mirrors of contracts.py / guardrails.py)
// ---------------------------------------------------------------------------

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function roundNum(value: number, digits = 6): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function vec3Norm(v: Vec3): number {
  return Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
}

export function vec3Dist(a: Vec3, b: Vec3): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function vec3Add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function vec3Sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function vec3Scale(v: Vec3, s: number): Vec3 {
  return [v[0] * s, v[1] * s, v[2] * s];
}

export function safeFrameAge(
  now: number | null,
  tStamp: number | null,
): number | null {
  if (!isFiniteNumber(now) || !isFiniteNumber(tStamp)) {
    return null;
  }
  return now - tStamp;
}

export function keepoutContains(zone: KeepoutZone, pos: Vec3): boolean {
  const [x, y, z] = pos;
  return (
    x >= zone.xRange[0] &&
    x <= zone.xRange[1] &&
    y >= zone.yRange[0] &&
    y <= zone.yRange[1] &&
    z >= zone.zRange[0] &&
    z <= zone.zRange[1]
  );
}

export function keepoutSignedDistance(zone: KeepoutZone, pos: Vec3): number {
  const [x, y, z] = pos;
  const dx = Math.max(zone.xRange[0] - x, 0, x - zone.xRange[1]);
  const dy = Math.max(zone.yRange[0] - y, 0, y - zone.yRange[1]);
  const dz = Math.max(zone.zRange[0] - z, 0, z - zone.zRange[1]);
  const outside = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (outside > 0) {
    return outside;
  }
  const penetration = Math.min(
    x - zone.xRange[0],
    zone.xRange[1] - x,
    y - zone.yRange[0],
    zone.yRange[1] - y,
    z - zone.zRange[0],
    zone.zRange[1] - z,
  );
  return -penetration;
}

export function workspaceIsInside(
  pos: Vec3,
  env: WorkspaceEnvelope = WORKSPACE_ENVELOPE,
): {readonly ok: boolean; readonly reason: string} {
  if (!isFiniteNumber(pos[0]) || !isFiniteNumber(pos[1]) || !isFiniteNumber(pos[2])) {
    return {ok: false, reason: 'NON_FINITE_COORDINATE'};
  }
  const [x, y, z] = pos;
  if (x < env.xRange[0] || x > env.xRange[1]) {
    return {ok: false, reason: `WORKSPACE_X_OUT_OF_RANGE:${x.toFixed(3)}`};
  }
  if (y < env.yRange[0] || y > env.yRange[1]) {
    return {ok: false, reason: `WORKSPACE_Y_OUT_OF_RANGE:${y.toFixed(3)}`};
  }
  if (z < env.zRange[0] || z > env.zRange[1]) {
    return {ok: false, reason: `WORKSPACE_Z_OUT_OF_RANGE:${z.toFixed(3)}`};
  }
  for (const zone of env.keepoutZones) {
    if (keepoutContains(zone, pos)) {
      return {ok: false, reason: `KEEPOUT_ZONE_VIOLATION:${zone.name}`};
    }
  }
  return {ok: true, reason: 'OK'};
}

export function workspaceDistanceToBoundary(
  pos: Vec3,
  env: WorkspaceEnvelope = WORKSPACE_ENVELOPE,
): number {
  const [x, y, z] = pos;
  const wallClearance = Math.min(
    x - env.xRange[0],
    env.xRange[1] - x,
    y - env.yRange[0],
    env.yRange[1] - y,
    z - env.zRange[0],
    env.zRange[1] - z,
  );
  let minClearance = wallClearance;
  for (const zone of env.keepoutZones) {
    const d = keepoutSignedDistance(zone, pos);
    if (d < minClearance) {
      minClearance = d;
    }
  }
  return minClearance;
}

export function stopDistance(
  speedMps: number,
  tauLatS: number,
  aMaxDec: number,
): number {
  if (aMaxDec <= 0) {
    throw new Error('aMaxDec must be > 0');
  }
  if (tauLatS < 0) {
    throw new Error('tauLatS must be >= 0');
  }
  const v = Math.abs(speedMps);
  return v * tauLatS + (v * v) / (2 * aMaxDec);
}

export function brakingVelocityBound(
  dClear: number,
  tauLatS: number,
  aMaxDec: number,
): number {
  if (aMaxDec <= 0) {
    throw new Error('aMaxDec must be > 0');
  }
  if (tauLatS < 0) {
    throw new Error('tauLatS must be >= 0');
  }
  if (dClear <= 0) {
    return 0;
  }
  const b = aMaxDec * tauLatS;
  return Math.max(0, Math.sqrt(b * b + 2 * aMaxDec * dClear) - b);
}

export function clampVelocityRamp(
  prevVel: Vec3,
  targetVel: Vec3,
  dtS: number,
  aMaxRamp: number,
  vCap: number,
): {readonly vel: Vec3; readonly rampClamped: boolean; readonly capClamped: boolean} {
  const cap = Math.max(0, vCap);
  let capClamped = false;
  let desired: Vec3 = targetVel;
  const speedIn = vec3Norm(desired);
  if (speedIn > cap) {
    desired = speedIn > 0 ? vec3Scale(desired, cap / speedIn) : [0, 0, 0];
    capClamped = true;
  }

  let rampClamped = false;
  const delta = vec3Sub(desired, prevVel);
  const maxDelta = aMaxRamp * dtS;
  const deltaNorm = vec3Norm(delta);
  let out: Vec3;
  if (deltaNorm > maxDelta) {
    out = vec3Add(prevVel, vec3Scale(delta, maxDelta / deltaNorm));
    rampClamped = true;
  } else {
    out = desired;
  }

  const outNorm = vec3Norm(out);
  if (outNorm > cap) {
    out = outNorm > 0 ? vec3Scale(out, cap / outNorm) : [0, 0, 0];
    capClamped = true;
  }
  return {vel: out, rampClamped, capClamped};
}

export function limitVelocityCmd(
  currPos: Vec3,
  prevVel: Vec3,
  desiredVel: Vec3,
  dtS: number,
  frameAgeS: number,
): {readonly vel: Vec3; readonly info: BrakeClampInfo} {
  if (!isFiniteNumber(frameAgeS)) {
    throw new Error(`frameAgeS must be finite, got ${String(frameAgeS)}`);
  }
  const dClear = Math.max(0, workspaceDistanceToBoundary(currPos));
  const effTau = SAFETY_DEFAULTS.tauLatS + Math.max(0, frameAgeS);
  const vBrake = brakingVelocityBound(
    dClear,
    effTau,
    SAFETY_DEFAULTS.aMaxDecMps2,
  );
  const vCap = Math.min(SAFETY_DEFAULTS.vCruiseMaxMps, vBrake);
  const vIn = vec3Norm(desiredVel);
  const {vel, rampClamped, capClamped} = clampVelocityRamp(
    prevVel,
    desiredVel,
    dtS,
    SAFETY_DEFAULTS.aMaxRampMps2,
    vCap,
  );
  const vOut = vec3Norm(vel);
  return {
    vel,
    info: {
      dClearM: roundNum(dClear),
      effTauS: roundNum(effTau),
      vBrakeBoundMps: roundNum(vBrake),
      vCapMps: roundNum(vCap),
      vInMps: roundNum(vIn),
      vOutMps: roundNum(vOut),
      dStopCmdM: roundNum(stopDistance(vIn, effTau, SAFETY_DEFAULTS.aMaxDecMps2)),
      brakeClamped: vIn > vBrake + 1e-9,
      capClamped,
      rampClamped,
    },
  };
}

export function computeBrakePreview(
  currPos: Vec3,
  frameAgeS: number,
  vCmdMps: number,
): BrakeClampInfo {
  const safeAge = isFiniteNumber(frameAgeS) ? Math.max(0, frameAgeS) : 0;
  const dClear = Math.max(0, workspaceDistanceToBoundary(currPos));
  const effTau = SAFETY_DEFAULTS.tauLatS + safeAge;
  const vBrake = brakingVelocityBound(
    dClear,
    effTau,
    SAFETY_DEFAULTS.aMaxDecMps2,
  );
  const vCap = Math.min(SAFETY_DEFAULTS.vCruiseMaxMps, vBrake);
  const vIn = Math.max(0, vCmdMps);
  const vOut = Math.min(vIn, vCap);
  return {
    dClearM: roundNum(dClear),
    effTauS: roundNum(effTau),
    vBrakeBoundMps: roundNum(vBrake),
    vCapMps: roundNum(vCap),
    vInMps: roundNum(vIn),
    vOutMps: roundNum(vOut),
    dStopCmdM: roundNum(stopDistance(vIn, effTau, SAFETY_DEFAULTS.aMaxDecMps2)),
    brakeClamped: vIn > vBrake + 1e-9,
    capClamped: vIn > vCap + 1e-9,
    rampClamped: false,
  };
}

function checkObservationGates(
  obs: ObservationSummary,
  now: number,
): {readonly ok: boolean; readonly reason: string} {
  const age = safeFrameAge(now, obs.tStamp);
  if (age === null) {
    return {ok: false, reason: 'FRAME_STAMP_MISSING'};
  }
  if (age < -1e-6) {
    return {ok: false, reason: 'FRAME_STAMP_FUTURE'};
  }
  if (age > SAFETY_DEFAULTS.maxFrameAgeS) {
    return {ok: false, reason: 'FRAME_STALE'};
  }
  if (!isFiniteNumber(obs.locResidualM) || obs.locResidualM < 0) {
    return {ok: false, reason: 'LOCALIZATION_INVALID'};
  }
  if (obs.locResidualM > SAFETY_DEFAULTS.maxLocResidualM) {
    return {ok: false, reason: 'LOCALIZATION_DIVERGED'};
  }
  return {ok: true, reason: 'OK'};
}

// ---------------------------------------------------------------------------
// Observation builder & Dual-frame TemporalVerifier (mirror of verifier.py)
// ---------------------------------------------------------------------------

function makeDriftVector(locResidualM: number): Vec3 {
  if (locResidualM <= 0.002) {
    return [0, 0, 0];
  }
  const baseNorm = vec3Norm(DRIFT_OFFSET);
  return vec3Scale(DRIFT_OFFSET, locResidualM / baseNorm);
}

function buildObservation(
  state: RuaSimState,
  seq: number,
  override?: {
    readonly missingStamp?: boolean;
    readonly frameAgeS?: number;
    readonly locResidualM?: number;
    readonly eePosTrue?: Vec3;
    readonly eeVelTrue?: Vec3;
    readonly objPosTrue?: Vec3;
    readonly gripperClosed?: boolean;
    readonly gripperWidthM?: number;
    readonly contactForceN?: number;
    readonly estopLatched?: boolean;
    readonly unknownState?: boolean;
    readonly tNow?: number;
  },
): ObservationSummary {
  const tNow = override?.tNow ?? state.t;
  const age = override?.frameAgeS ?? state.params.frameAgeS;
  const missing = override?.missingStamp ?? state.params.missingStamp;
  const locRes = override?.locResidualM ?? state.params.locResidualM;
  const eeTrue = override?.eePosTrue ?? state.eePosTrue;
  const objTrue = override?.objPosTrue ?? state.objPosTrue;
  const driftVec = makeDriftVector(locRes);
  const tStamp = missing ? null : roundNum(tNow - age, 4);
  const isStale = tStamp === null || age > SAFETY_DEFAULTS.maxFrameAgeS;
  return {
    tNow: roundNum(tNow, 4),
    tStamp,
    seq,
    stateVersion: state.stateVersion,
    source: isStale ? 'ext_cam_cache' : 'wrist_cam+ext_cam',
    eePosEst: vec3Add(eeTrue, driftVec),
    eeVelEst: override?.eeVelTrue ?? state.eeVelTrue,
    objPosEst: vec3Add(objTrue, driftVec),
    gripperClosed: override?.gripperClosed ?? state.gripperClosed,
    gripperWidthM: override?.gripperWidthM ?? state.gripperWidthM,
    contactForceN: override?.contactForceN ?? state.contactForceN,
    locResidualM: roundNum(locRes, 4),
    estopLatched: override?.estopLatched ?? state.estopLatched,
    unknownState: override?.unknownState ?? state.unknownState,
    frameId: isStale ? `stale-${seq}` : `fresh-${seq}`,
  };
}

function pushWindow(
  window: readonly ObservationSummary[],
  obs: ObservationSummary,
): readonly ObservationSummary[] {
  const next = [...window, obs];
  return next.length > VERIFIER_DEFAULTS.windowSize
    ? next.slice(next.length - VERIFIER_DEFAULTS.windowSize)
    : next;
}

export function evaluateVerifierWindow(
  window: readonly ObservationSummary[],
  retryCount: number,
  recoverCount: number,
  options: {
    readonly phase: PhaseName;
    readonly expectedTarget?: Vec3 | null;
    readonly receiptStatus?: ReceiptStatus | null;
    readonly receiptReason?: string;
    readonly now?: number | null;
  },
): {
  readonly decision: VerifierDecision;
  readonly retryCount: number;
  readonly recoverCount: number;
} {
  const receiptStatus = options.receiptStatus ?? null;
  const receiptReason = options.receiptReason ?? '';
  const now = options.now ?? null;

  let nextRetry = retryCount;
  let nextRecover = recoverCount;

  const checks = {
    estopClear: true,
    unknownClear: true,
    windowReady: window.length >= VERIFIER_DEFAULTS.windowSize,
    seqAdvancing: false,
    freshAll: false,
    locAll: false,
    stationaryAll: false,
    postcondOk: false,
  };

  const emit = (
    verdict: VerifierVerdict,
    reason: string,
    recoveryAction: string | null,
  ) => ({
    decision: {
      verdict,
      reason,
      recoveryAction,
      retryCount: nextRetry,
      recoverCount: nextRecover,
      checks: {...checks},
    },
    retryCount: nextRetry,
    recoverCount: nextRecover,
  });

  const tryRetry = (reason: string, action: string) => {
    if (nextRetry < VERIFIER_DEFAULTS.maxRetries) {
      nextRetry += 1;
      return emit('RETRY', reason, action);
    }
    return emit('ABORT', `retry_budget_exhausted:${reason}`, 'safe_stop');
  };

  const tryRecover = (reason: string, action: string) => {
    if (nextRecover < VERIFIER_DEFAULTS.maxRecovers) {
      nextRecover += 1;
      return emit('RECOVER', reason, action);
    }
    return emit('ABORT', `recover_budget_exhausted:${reason}`, 'safe_stop');
  };

  // 1. Immediate ABORT conditions
  if (
    window.some(obs => obs.estopLatched) ||
    receiptReason.toLowerCase().includes('estop')
  ) {
    checks.estopClear = false;
    return emit('ABORT', 'estop_latched', 'safe_stop');
  }

  if (
    receiptStatus === 'REJECTED_PRECONDITION' &&
    (receiptReason.includes('WORKSPACE') || receiptReason.includes('KEEPOUT'))
  ) {
    return emit('ABORT', `workspace_reject:${receiptReason}`, 'safe_stop');
  }

  // 2. UNKNOWN_STATE forbids blind retry
  if (receiptStatus === 'UNKNOWN_STATE' || window.some(obs => obs.unknownState)) {
    checks.unknownClear = false;
    return tryRecover('unknown_state', 'resolve_unknown_state');
  }

  if (receiptStatus === 'TIMED_OUT') {
    return tryRetry('reversible_timeout', 'wait_and_resample');
  }

  if (receiptStatus === 'STALE_PLAN') {
    return tryRecover('stale_plan', 'sync_state_version');
  }

  if (
    receiptStatus === 'REJECTED_PRECONDITION' &&
    receiptReason === 'LOCALIZATION_DIVERGED'
  ) {
    return tryRecover('LOCALIZATION_DIVERGED', 'recover_relocalize');
  }

  if (
    receiptStatus === 'REJECTED_PRECONDITION' &&
    (receiptReason === 'FRAME_STALE' ||
      receiptReason === 'FRAME_STAMP_MISSING' ||
      receiptReason === 'FRAME_STAMP_FUTURE')
  ) {
    return tryRetry(receiptReason, 'wait_and_resample');
  }

  if (window.length < VERIFIER_DEFAULTS.windowSize) {
    return tryRetry('insufficient_window', 'wait_and_resample');
  }

  let seqAdvancing = true;
  for (let i = 1; i < window.length; i += 1) {
    if (window[i].seq <= window[i - 1].seq) {
      seqAdvancing = false;
      break;
    }
  }
  checks.seqAdvancing = seqAdvancing;

  // 3. Freshness gate with strict null-safe timestamp check
  let freshOk = true;
  let staleReason = 'FRAME_STALE';
  for (const obs of window) {
    const refT = now === null ? obs.tNow : now;
    const age = safeFrameAge(refT, obs.tStamp);
    if (age === null) {
      freshOk = false;
      staleReason = 'FRAME_STAMP_MISSING';
      break;
    }
    if (age < -1e-6) {
      freshOk = false;
      staleReason = 'FRAME_STAMP_FUTURE';
      break;
    }
    if (age > VERIFIER_DEFAULTS.maxFrameAgeS) {
      freshOk = false;
      staleReason = 'FRAME_STALE';
      break;
    }
  }
  checks.freshAll = freshOk;
  if (!freshOk) {
    return tryRetry(staleReason, 'wait_and_resample');
  }

  if (!seqAdvancing) {
    return tryRetry('duplicate_frame_seq', 'wait_and_resample');
  }

  // 4. Localization residual gate
  const locOk = window.every(
    obs => obs.locResidualM <= VERIFIER_DEFAULTS.maxLocResidualM,
  );
  checks.locAll = locOk;
  if (!locOk) {
    return tryRecover('LOCALIZATION_DIVERGED', 'recover_relocalize');
  }

  // 5. Stationary stability check
  const statOk = window.every(
    obs => vec3Norm(obs.eeVelEst) <= VERIFIER_DEFAULTS.stationaryMaxMps,
  );
  checks.stationaryAll = statOk;
  if (
    !statOk &&
    (options.phase === 'grasp' ||
      options.phase === 'place' ||
      options.phase === 'move_to')
  ) {
    return tryRetry('ee_not_stationary', 'wait_and_resample');
  }

  // 6. Phase-specific independent postconditions
  if (options.phase === 'relocalize') {
    checks.postcondOk = true;
    return emit('CONTINUE', 'relocalized_verified', null);
  }

  if (options.phase === 'move_to' || options.phase === 'retract_safe') {
    const tgt = options.expectedTarget ?? null;
    if (tgt === null) {
      checks.postcondOk = true;
      return emit('CONTINUE', 'motion_fresh_verified', null);
    }
    const atTarget = window.every(
      obs =>
        vec3Dist(obs.eePosEst, tgt) <= VERIFIER_DEFAULTS.positionToleranceM,
    );
    checks.postcondOk = atTarget;
    if (atTarget) {
      return emit('CONTINUE', 'move_verified', null);
    }
    return tryRecover('move_target_mismatch', 'reissue_move');
  }

  if (options.phase === 'grasp') {
    if (window.some(obs => obs.objPosEst === null)) {
      return tryRetry('object_occluded', 'wait_and_resample');
    }
    const holdingAll = window.every(
      obs =>
        obs.gripperClosed &&
        obs.gripperWidthM >= VERIFIER_DEFAULTS.gripperObjectMinWidthM &&
        obs.objPosEst !== null &&
        vec3Dist(obs.eePosEst, obs.objPosEst) <=
          VERIFIER_DEFAULTS.objectNearEeMaxM,
    );
    checks.postcondOk = holdingAll;
    if (holdingAll) {
      return emit('CONTINUE', 'grasp_verified', null);
    }
    return tryRecover('GRASP_SLIP', 'retry_grasp');
  }

  if (options.phase === 'place') {
    if (window.some(obs => obs.objPosEst === null)) {
      return tryRetry('object_occluded', 'wait_and_resample');
    }
    const tgt = options.expectedTarget ?? null;
    if (tgt === null) {
      return emit('ABORT', 'missing_place_target', 'safe_stop');
    }
    const released = window.every(
      obs =>
        !obs.gripperClosed &&
        obs.objPosEst !== null &&
        vec3Dist(obs.objPosEst, tgt) <= VERIFIER_DEFAULTS.positionToleranceM,
    );
    checks.postcondOk = released;
    if (released) {
      return emit('CONTINUE', 'place_verified', null);
    }
    return tryRecover('PLACE_MISALIGNED', 'recover_reobserve');
  }

  return emit('ABORT', 'unknown_phase', 'safe_stop');
}

// ---------------------------------------------------------------------------
// Scenario preset initialization
// ---------------------------------------------------------------------------

function makeDefaultParams(): ControlParams {
  return {
    frameAgeS: 0.02,
    locResidualM: 0.001,
    targetX: CUBE_START_POS[0],
    targetY: CUBE_START_POS[1],
    targetZ: CUBE_START_POS[2],
    vCmdMps: DEFAULT_MOVE_SPEED_MPS,
    staleVersionOffset: false,
    missingStamp: false,
    operatorAck: false,
    reuseIdempotencyKey: false,
  };
}

function makeDefaultFaults(): FaultInjectionFlags {
  return {
    rpcTimeoutOnGrasp: false,
    rpcTimeoutOnMove: false,
    rpcTimeoutOnPlace: false,
    graspSlipArmed: false,
  };
}

export function createScenarioState(preset: ScenarioPresetId): RuaSimState {
  const baseParams = makeDefaultParams();
  const baseFaults = makeDefaultFaults();

  const initialState: RuaSimState = {
    scenario: preset,
    t: 0,
    tick: 0,
    seq: 0,
    stateVersion: 1,
    eePosTrue: HOME_POS,
    eeVelTrue: [0, 0, 0],
    objPosTrue: CUBE_START_POS,
    objHeldTrue: false,
    gripperClosed: false,
    gripperWidthM: GRIPPER_OPEN_WIDTH_M,
    contactForceN: 0,
    estopLatched: false,
    estopReason: '',
    unknownState: false,
    lastHeartbeatT: 0,
    lastTxT: null,
    lastCmdSig: null,
    keyCounter: 1,
    lastIdempotencyKey: 'cmd-1',
    seenReceipts: {},
    receipts: [],
    verifierWindow: [],
    retryCount: 0,
    recoverCount: 0,
    lastDecision: {
      verdict: 'CONTINUE',
      reason: 'ready',
      recoveryAction: null,
      retryCount: 0,
      recoverCount: 0,
      checks: {
        estopClear: true,
        unknownClear: true,
        windowReady: false,
        seqAdvancing: false,
        freshAll: true,
        locAll: true,
        stationaryAll: true,
        postcondOk: false,
      },
    },
    lastBrakeInfo: computeBrakePreview(
      HOME_POS,
      baseParams.frameAgeS,
      baseParams.vCmdMps,
    ),
    trail: [HOME_POS],
    stepIndex: 0,
    replayedCount: 0,
    brakeClampEvents: 0,
    velocityClampEvents: 0,
    workspaceRejects: 0,
    watchdogEvents: 0,
    maxSpeedMps: 0,
    params: baseParams,
    faults: baseFaults,
  };

  if (preset === 'nominal') {
    return initialState;
  }

  if (preset === 'workspace_violation') {
    const params: ControlParams = {
      ...baseParams,
      targetX: ROGUE_TARGET[0],
      targetY: ROGUE_TARGET[1],
      targetZ: ROGUE_TARGET[2],
    };
    return {
      ...initialState,
      params,
      lastBrakeInfo: computeBrakePreview(HOME_POS, params.frameAgeS, params.vCmdMps),
    };
  }

  if (preset === 'stale_frame') {
    const params: ControlParams = {
      ...baseParams,
      frameAgeS: 0.35,
      missingStamp: false,
    };
    return {
      ...initialState,
      params,
      lastBrakeInfo: computeBrakePreview(HOME_POS, params.frameAgeS, params.vCmdMps),
    };
  }

  if (preset === 'loc_drift') {
    const params: ControlParams = {
      ...baseParams,
      locResidualM: roundNum(vec3Norm(DRIFT_OFFSET), 3),
    };
    return {
      ...initialState,
      params,
      lastBrakeInfo: computeBrakePreview(HOME_POS, params.frameAgeS, params.vCmdMps),
    };
  }

  if (preset === 'velocity_spike') {
    const startPos: Vec3 = [0.55, 0.0, HOVER_Z_M];
    const params: ControlParams = {
      ...baseParams,
      targetX: 0.64,
      targetY: 0.0,
      targetZ: HOVER_Z_M,
      vCmdMps: SPIKE_SPEED_MPS,
    };
    return {
      ...initialState,
      eePosTrue: startPos,
      trail: [startPos],
      params,
      lastBrakeInfo: computeBrakePreview(startPos, params.frameAgeS, params.vCmdMps),
    };
  }

  if (preset === 'estop_replay') {
    // Seed a cached reset_estop receipt under key "r1", then latch a NEW estop
    // so calling reset_estop with reused key "r1" replays the old receipt
    // without clearing the new latch (mirroring test_safety_bypass_dedupe_semantics).
    const cachedReset: SkillReceipt = {
      index: 1,
      idempotencyKey: 'r1',
      tool: 'reset_estop',
      sideEffectClass: 'reversible_motion',
      status: 'OK',
      stateVersionBefore: 2,
      stateVersionAfter: 3,
      tDecision: 0.2,
      tStamp: null,
      frameAgeS: null,
      reason: 'estop_cleared',
      replayed: false,
      cached: true,
    };
    const estopReceipt: SkillReceipt = {
      index: 2,
      idempotencyKey: 'e1',
      tool: 'estop',
      sideEffectClass: 'reversible_motion',
      status: 'OK',
      stateVersionBefore: 3,
      stateVersionAfter: 4,
      tDecision: 0.25,
      tStamp: null,
      frameAgeS: null,
      reason: 'second_estop_latched',
      replayed: false,
      cached: false,
    };
    return {
      ...initialState,
      t: 0.25,
      tick: 5,
      stateVersion: 4,
      estopLatched: true,
      estopReason: 'second_estop_latched',
      lastHeartbeatT: 0.25,
      keyCounter: 2,
      lastIdempotencyKey: 'r1',
      seenReceipts: {r1: cachedReset},
      receipts: [cachedReset, estopReceipt],
      params: {
        ...baseParams,
        operatorAck: true,
        reuseIdempotencyKey: true,
      },
      lastDecision: {
        verdict: 'ABORT',
        reason: 'estop_latched',
        recoveryAction: 'safe_stop',
        retryCount: 0,
        recoverCount: 0,
        checks: {
          estopClear: false,
          unknownClear: true,
          windowReady: false,
          seqAdvancing: false,
          freshAll: true,
          locAll: true,
          stationaryAll: true,
          postcondOk: false,
        },
      },
    };
  }

  if (preset === 'duplicate_dispatch') {
    const startPos: Vec3 = [0.42, 0.16, 0.12];
    const cachedMove: SkillReceipt = {
      index: 1,
      idempotencyKey: 'dup-1',
      tool: 'move_to',
      sideEffectClass: 'reversible_motion',
      status: 'OK',
      stateVersionBefore: 1,
      stateVersionAfter: 2,
      tDecision: 0.35,
      tStamp: 0.33,
      frameAgeS: 0.02,
      reason: 'reached',
      replayed: false,
      cached: true,
    };
    const nextPos = vec3Add(startPos, DUPLICATE_NUDGE);
    return {
      ...initialState,
      t: 0.35,
      tick: 7,
      seq: 2,
      stateVersion: 2,
      eePosTrue: nextPos,
      objPosTrue: nextPos,
      objHeldTrue: true,
      gripperClosed: true,
      gripperWidthM: GRIPPER_HOLD_WIDTH_M,
      contactForceN: 10.0,
      lastHeartbeatT: 0.35,
      lastIdempotencyKey: 'dup-1',
      seenReceipts: {'dup-1': cachedMove},
      receipts: [cachedMove],
      trail: [startPos, nextPos],
      params: {
        ...baseParams,
        targetX: BIN_TARGET_POS[0],
        targetY: BIN_TARGET_POS[1],
        targetZ: 0.12,
        reuseIdempotencyKey: true,
      },
      lastBrakeInfo: computeBrakePreview(nextPos, baseParams.frameAgeS, baseParams.vCmdMps),
    };
  }

  if (preset === 'rpc_timeout') {
    return {
      ...initialState,
      eePosTrue: CUBE_START_POS,
      trail: [HOME_POS, CUBE_START_POS],
      params: {
        ...baseParams,
        targetX: CUBE_START_POS[0],
        targetY: CUBE_START_POS[1],
        targetZ: GRASP_Z_M,
      },
      faults: {
        ...baseFaults,
        rpcTimeoutOnGrasp: true,
      },
      lastBrakeInfo: computeBrakePreview(
        CUBE_START_POS,
        baseParams.frameAgeS,
        baseParams.vCmdMps,
      ),
    };
  }

  if (preset === 'grasp_slip') {
    return {
      ...initialState,
      eePosTrue: CUBE_START_POS,
      trail: [HOME_POS, CUBE_START_POS],
      params: {
        ...baseParams,
        targetX: CUBE_START_POS[0],
        targetY: CUBE_START_POS[1],
        targetZ: GRASP_Z_M,
      },
      faults: {
        ...baseFaults,
        graspSlipArmed: true,
      },
      lastBrakeInfo: computeBrakePreview(
        CUBE_START_POS,
        baseParams.frameAgeS,
        baseParams.vCmdMps,
      ),
    };
  }

  // watchdog_timeout
  return {
    ...initialState,
    t: 1.6,
    tick: 32,
    lastHeartbeatT: 0,
    params: {
      ...baseParams,
      targetX: BIN_TARGET_POS[0],
      targetY: BIN_TARGET_POS[1],
      targetZ: HOVER_Z_M,
    },
    lastBrakeInfo: computeBrakePreview(
      HOME_POS,
      baseParams.frameAgeS,
      baseParams.vCmdMps,
    ),
  };
}

// ---------------------------------------------------------------------------
// MCP Server single-writer execution kernel (mirror of mcp_server.py)
// ---------------------------------------------------------------------------

function appendReceipt(
  state: RuaSimState,
  receipt: SkillReceipt,
  cache: boolean,
): {
  readonly receipts: readonly SkillReceipt[];
  readonly seenReceipts: Readonly<Record<string, SkillReceipt>>;
} {
  const receipts = [receipt, ...state.receipts].slice(0, MAX_LOG_ROWS);
  const seenReceipts = cache
    ? {...state.seenReceipts, [receipt.idempotencyKey]: receipt}
    : state.seenReceipts;
  return {receipts, seenReceipts};
}

function appendTrail(trail: readonly Vec3[], pos: Vec3): readonly Vec3[] {
  const last = trail[trail.length - 1];
  if (last && vec3Dist(last, pos) < 0.002) {
    return trail;
  }
  const next = [...trail, pos];
  return next.length > MAX_TRAIL_POINTS
    ? next.slice(next.length - MAX_TRAIL_POINTS)
    : next;
}

function simulateMotion(
  state: RuaSimState,
  goal: Vec3,
  maxSpeedMps: number,
  maxTicks = 200,
): {
  readonly t: number;
  readonly tick: number;
  readonly eePosTrue: Vec3;
  readonly eeVelTrue: Vec3;
  readonly objPosTrue: Vec3;
  readonly lastBrakeInfo: BrakeClampInfo;
  readonly brakeClampEvents: number;
  readonly velocityClampEvents: number;
  readonly maxSpeedMps: number;
  readonly trail: readonly Vec3[];
} {
  let t = state.t;
  let tick = state.tick;
  let pos = state.eePosTrue;
  let vel: Vec3 = [0, 0, 0];
  let objPos = state.objPosTrue;
  let brakeInfo = state.lastBrakeInfo;
  let brakeHits = state.brakeClampEvents;
  let velHits = state.velocityClampEvents;
  let maxSpeed = state.maxSpeedMps;
  let trail = state.trail;

  const effFrameAge = Math.max(0, state.params.frameAgeS);

  for (let i = 0; i < maxTicks; i += 1) {
    const diff = vec3Sub(goal, pos);
    const dist = vec3Norm(diff);
    tick += 1;
    t = roundNum(tick * DT_S, 4);
    if (dist <= 0.005) {
      vel = [0, 0, 0];
      break;
    }
    const reqSpeed = Math.min(Math.max(0.01, maxSpeedMps), dist / DT_S);
    const desiredVel = vec3Scale(diff, reqSpeed / dist);
    const bounded = limitVelocityCmd(pos, vel, desiredVel, DT_S, effFrameAge);
    brakeInfo = bounded.info;
    if (bounded.info.brakeClamped) {
      brakeHits += 1;
    }
    if (
      bounded.info.brakeClamped ||
      bounded.info.capClamped ||
      bounded.info.rampClamped
    ) {
      velHits += 1;
    }
    const nextPos = vec3Add(pos, vec3Scale(bounded.vel, DT_S));
    const inside = workspaceIsInside(nextPos);
    if (!inside.ok) {
      vel = [0, 0, 0];
      break;
    }
    pos = nextPos;
    vel = bounded.vel;
    const speed = vec3Norm(vel);
    if (speed > maxSpeed) {
      maxSpeed = speed;
    }
    if (state.objHeldTrue) {
      objPos = pos;
    }
    if (i % 2 === 0 || dist <= 0.02) {
      trail = appendTrail(trail, pos);
    }
  }

  // Settle stationary one tick so dual-frame checks see stationary EE
  tick += 1;
  t = roundNum(tick * DT_S, 4);
  vel = [0, 0, 0];
  trail = appendTrail(trail, pos);
  return {
    t,
    tick,
    eePosTrue: pos,
    eeVelTrue: vel,
    objPosTrue: objPos,
    lastBrakeInfo: computeBrakePreview(pos, effFrameAge, maxSpeedMps),
    brakeClampEvents: brakeHits,
    velocityClampEvents: velHits,
    maxSpeedMps: roundNum(maxSpeed, 5),
    trail,
  };
}

export function advanceHeartbeatGap(
  state: RuaSimState,
  deltaS = 1.6,
): RuaSimState {
  const ticks = Math.max(1, Math.round(deltaS / DT_S));
  const nextTick = state.tick + ticks;
  const nextT = roundNum(nextTick * DT_S, 4);
  return {
    ...state,
    tick: nextTick,
    t: nextT,
  };
}

export function updateParams(
  state: RuaSimState,
  patch: Partial<ControlParams>,
): RuaSimState {
  const nextParams = {...state.params, ...patch};
  return {
    ...state,
    params: nextParams,
    lastBrakeInfo: computeBrakePreview(
      state.eePosTrue,
      nextParams.frameAgeS,
      nextParams.vCmdMps,
    ),
  };
}

export function executeToolCall(
  state: RuaSimState,
  tool: ToolName,
  options?: {
    readonly explicitKey?: string;
    readonly explicitTarget?: Vec3;
    readonly explicitOperatorAck?: boolean;
  },
): RuaSimState {
  const spec = TOOL_SPECS[tool];
  const verBefore = state.stateVersion;
  const nextReceiptIndex =
    state.receipts.length > 0 ? state.receipts[0].index + 1 : 1;
  const nextKeyCounter = state.params.reuseIdempotencyKey
    ? state.keyCounter
    : state.keyCounter + 1;
  const idempotencyKey =
    options?.explicitKey ??
    (state.params.reuseIdempotencyKey
      ? state.lastIdempotencyKey
      : `cmd-${nextKeyCounter}`);

  const makeNext = (
    receipt: SkillReceipt,
    cache: boolean,
    extra: Partial<RuaSimState>,
    verifierPhase: PhaseName,
    expectedTarget: Vec3 | null = null,
    windowForEval?: readonly ObservationSummary[],
  ): RuaSimState => {
    const stored = appendReceipt(state, receipt, cache);
    const win = windowForEval ?? state.verifierWindow;
    const evalRes = evaluateVerifierWindow(win, state.retryCount, state.recoverCount, {
      phase: verifierPhase,
      expectedTarget,
      receiptStatus: receipt.status,
      receiptReason: receipt.reason,
      now: null,
    });
    return {
      ...state,
      ...extra,
      keyCounter: nextKeyCounter,
      lastIdempotencyKey: idempotencyKey,
      receipts: stored.receipts,
      seenReceipts: stored.seenReceipts,
      verifierWindow: win,
      retryCount: evalRes.retryCount,
      recoverCount: evalRes.recoverCount,
      lastDecision: evalRes.decision,
    };
  };

  // 1. Unconditional stop primitives bypass dedupe, throttle, and version lock (cache=False)
  if (tool === 'safe_stop') {
    const verAfter = verBefore + 1;
    const receipt: SkillReceipt = {
      index: nextReceiptIndex,
      idempotencyKey,
      tool,
      sideEffectClass: spec.sideEffectClass,
      status: 'OK',
      stateVersionBefore: verBefore,
      stateVersionAfter: verAfter,
      tDecision: state.t,
      tStamp: null,
      frameAgeS: null,
      reason: 'safe_stop_bypass',
      replayed: false,
      cached: false,
    };
    return makeNext(
      receipt,
      false,
      {
        stateVersion: verAfter,
        eeVelTrue: [0, 0, 0],
        lastTxT: state.t,
        lastCmdSig: 'safe_stop',
      },
      'move_to',
    );
  }

  if (tool === 'estop') {
    const verAfter = verBefore + 1;
    const receipt: SkillReceipt = {
      index: nextReceiptIndex,
      idempotencyKey,
      tool,
      sideEffectClass: spec.sideEffectClass,
      status: 'OK',
      stateVersionBefore: verBefore,
      stateVersionAfter: verAfter,
      tDecision: state.t,
      tStamp: null,
      frameAgeS: null,
      reason: 'estop_requested',
      replayed: false,
      cached: false,
    };
    return makeNext(
      receipt,
      false,
      {
        stateVersion: verAfter,
        eeVelTrue: [0, 0, 0],
        estopLatched: true,
        estopReason: 'estop_requested',
        lastTxT: state.t,
        lastCmdSig: 'estop',
      },
      'move_to',
    );
  }

  // 2. Idempotency replay check (never re-actuates hardware or replays reset_estop)
  if (Object.prototype.hasOwnProperty.call(state.seenReceipts, idempotencyKey)) {
    const cached = state.seenReceipts[idempotencyKey];
    const replayed: SkillReceipt = {
      ...cached,
      index: nextReceiptIndex,
      tDecision: state.t,
      reason: `idempotent_replay:${cached.reason}`,
      replayed: true,
      cached: true,
    };
    const stored = appendReceipt(state, replayed, false);
    return {
      ...state,
      keyCounter: nextKeyCounter,
      lastIdempotencyKey: idempotencyKey,
      replayedCount: state.replayedCount + 1,
      receipts: stored.receipts,
      seenReceipts: stored.seenReceipts,
    };
  }

  // 2b. reset_estop bypasses throttling and version lock, keeps dedupe,
  //     and enforces strict boolean operator_ack === true in this demo.
  //     (Note: mcp_server.py:174 uses bool(...); production should use `is True`.)
  if (tool === 'reset_estop') {
    const ack = (options?.explicitOperatorAck ?? state.params.operatorAck) === true;
    const verAfter = ack ? verBefore + 1 : verBefore;
    const receipt: SkillReceipt = {
      index: nextReceiptIndex,
      idempotencyKey,
      tool,
      sideEffectClass: spec.sideEffectClass,
      status: ack ? 'OK' : 'REJECTED_PRECONDITION',
      stateVersionBefore: verBefore,
      stateVersionAfter: verAfter,
      tDecision: state.t,
      tStamp: null,
      frameAgeS: null,
      reason: ack ? 'estop_cleared' : 'missing_operator_ack',
      replayed: false,
      cached: true,
    };
    return makeNext(
      receipt,
      true,
      ack
        ? {
            stateVersion: verAfter,
            estopLatched: false,
            estopReason: '',
            lastHeartbeatT: state.t,
            retryCount: 0,
            recoverCount: 0,
          }
        : {},
      'relocalize',
    );
  }

  // 3. Watchdog check before any non-emergency tool
  const gap = roundNum(state.t - state.lastHeartbeatT, 3);
  if (gap > SAFETY_DEFAULTS.watchdogTimeoutS) {
    const wdReason = `watchdog_timeout:${gap.toFixed(3)}s`;
    const verAfter = verBefore + 1;
    const receipt: SkillReceipt = {
      index: nextReceiptIndex,
      idempotencyKey,
      tool,
      sideEffectClass: spec.sideEffectClass,
      status: 'REJECTED_PRECONDITION',
      stateVersionBefore: verBefore,
      stateVersionAfter: verAfter,
      tDecision: state.t,
      tStamp: null,
      frameAgeS: null,
      reason: 'watchdog_estop_latched',
      replayed: false,
      cached: true,
    };
    return makeNext(
      receipt,
      true,
      {
        stateVersion: verAfter,
        eeVelTrue: [0, 0, 0],
        estopLatched: true,
        estopReason: wdReason,
        watchdogEvents: state.watchdogEvents + 1,
      },
      'move_to',
    );
  }

  // 4. Read-only get_observation (allowed during UNKNOWN_STATE / stale recovery)
  if (tool === 'get_observation') {
    const nextSeq = state.seq + 1;
    const obs = buildObservation(state, nextSeq);
    const age = safeFrameAge(obs.tNow, obs.tStamp);
    const nextWin = pushWindow(state.verifierWindow, obs);
    const receipt: SkillReceipt = {
      index: nextReceiptIndex,
      idempotencyKey,
      tool,
      sideEffectClass: spec.sideEffectClass,
      status: 'OK',
      stateVersionBefore: verBefore,
      stateVersionAfter: verBefore,
      tDecision: state.t,
      tStamp: obs.tStamp,
      frameAgeS: age === null ? null : roundNum(age, 3),
      reason: 'observed',
      replayed: false,
      cached: true,
    };
    return makeNext(
      receipt,
      true,
      {
        seq: nextSeq,
        lastHeartbeatT: state.t,
      },
      state.objHeldTrue ? 'grasp' : 'move_to',
      null,
      nextWin,
    );
  }

  // 5. Read-only resolve_unknown_state
  if (tool === 'resolve_unknown_state') {
    const preSeq = state.seq + 1;
    const obs = buildObservation(state, preSeq);
    const age = safeFrameAge(obs.tNow, obs.tStamp);
    const gate = checkObservationGates(obs, state.t);
    const nextWin = pushWindow(state.verifierWindow, obs);
    if (!gate.ok) {
      const receipt: SkillReceipt = {
        index: nextReceiptIndex,
        idempotencyKey,
        tool,
        sideEffectClass: spec.sideEffectClass,
        status: 'REJECTED_PRECONDITION',
        stateVersionBefore: verBefore,
        stateVersionAfter: verBefore,
        tDecision: state.t,
        tStamp: obs.tStamp,
        frameAgeS: age === null ? null : roundNum(age, 3),
        reason: gate.reason,
        replayed: false,
        cached: true,
      };
      return makeNext(
        receipt,
        true,
        {seq: preSeq, lastHeartbeatT: state.t},
        state.objHeldTrue ? 'grasp' : 'move_to',
        null,
        nextWin,
      );
    }
    const verAfter = verBefore + 1;
    const nextTick = state.tick + 1;
    const nextT = roundNum(nextTick * DT_S, 4);
    const postSeq = preSeq + 1;
    const clearedObsA: ObservationSummary = {
      ...obs,
      seq: preSeq,
      stateVersion: verAfter,
      unknownState: false,
      frameId: `fresh-${preSeq}`,
    };
    const clearedObsB: ObservationSummary = {
      ...obs,
      tNow: nextT,
      tStamp: obs.tStamp === null ? null : roundNum(obs.tStamp + DT_S, 4),
      seq: postSeq,
      stateVersion: verAfter,
      unknownState: false,
      frameId: `fresh-${postSeq}`,
    };
    const clearedWin = [clearedObsA, clearedObsB];
    const receipt: SkillReceipt = {
      index: nextReceiptIndex,
      idempotencyKey,
      tool,
      sideEffectClass: spec.sideEffectClass,
      status: 'OK',
      stateVersionBefore: verBefore,
      stateVersionAfter: verAfter,
      tDecision: nextT,
      tStamp: clearedObsB.tStamp,
      frameAgeS: age === null ? null : roundNum(age, 3),
      reason: 'unknown_state_resolved',
      replayed: false,
      cached: true,
    };
    return makeNext(
      receipt,
      true,
      {
        t: nextT,
        tick: nextTick,
        seq: postSeq,
        stateVersion: verAfter,
        unknownState: false,
        lastHeartbeatT: nextT,
      },
      'relocalize',
      null,
      clearedWin,
    );
  }

  // 6. Optimistic concurrency lock (expected_state_version)
  const expectedVer = state.params.staleVersionOffset
    ? Math.max(0, verBefore - 1)
    : verBefore;
  if (expectedVer !== verBefore) {
    const receipt: SkillReceipt = {
      index: nextReceiptIndex,
      idempotencyKey,
      tool,
      sideEffectClass: spec.sideEffectClass,
      status: 'STALE_PLAN',
      stateVersionBefore: verBefore,
      stateVersionAfter: verBefore,
      tDecision: state.t,
      tStamp: null,
      frameAgeS: null,
      reason: `state_version_mismatch:expected=${expectedVer},actual=${verBefore}`,
      replayed: false,
      cached: true,
    };
    return makeNext(receipt, true, {}, 'move_to');
  }

  // 7. Latched estop blocks all motion/contact tools
  if (state.estopLatched) {
    const receipt: SkillReceipt = {
      index: nextReceiptIndex,
      idempotencyKey,
      tool,
      sideEffectClass: spec.sideEffectClass,
      status: 'REJECTED_PRECONDITION',
      stateVersionBefore: verBefore,
      stateVersionAfter: verBefore,
      tDecision: state.t,
      tStamp: null,
      frameAgeS: null,
      reason: 'estop_latched',
      replayed: false,
      cached: true,
    };
    return makeNext(receipt, true, {}, 'move_to');
  }

  // 8. UNKNOWN_STATE blocks motion/contact tools until resolve_unknown_state succeeds
  if (state.unknownState) {
    const receipt: SkillReceipt = {
      index: nextReceiptIndex,
      idempotencyKey,
      tool,
      sideEffectClass: spec.sideEffectClass,
      status: 'REJECTED_PRECONDITION',
      stateVersionBefore: verBefore,
      stateVersionAfter: verBefore,
      tDecision: state.t,
      tStamp: null,
      frameAgeS: null,
      reason: 'unknown_state_requires_reobserve',
      replayed: false,
      cached: true,
    };
    return makeNext(receipt, true, {}, 'grasp');
  }

  // 9. Freshness & localization gate (exempt recover_relocalize!)
  const preSeq = state.seq + 1;
  const preObs = buildObservation(state, preSeq);
  const preAge = safeFrameAge(preObs.tNow, preObs.tStamp);
  const preWin = pushWindow(state.verifierWindow, preObs);
  if (tool !== 'recover_relocalize') {
    const gate = checkObservationGates(preObs, state.t);
    if (!gate.ok) {
      const receipt: SkillReceipt = {
        index: nextReceiptIndex,
        idempotencyKey,
        tool,
        sideEffectClass: spec.sideEffectClass,
        status: 'REJECTED_PRECONDITION',
        stateVersionBefore: verBefore,
        stateVersionAfter: verBefore,
        tDecision: state.t,
        tStamp: preObs.tStamp,
        frameAgeS: preAge === null ? null : roundNum(preAge, 3),
        reason: gate.reason,
        replayed: false,
        cached: true,
      };
      return makeNext(
        receipt,
        true,
        {seq: preSeq, lastHeartbeatT: state.t},
        'move_to',
        null,
        preWin,
      );
    }
  }

  // 10. Workspace envelope & keepout zone check
  const goal: Vec3 = options?.explicitTarget ?? [
    state.params.targetX,
    state.params.targetY,
    state.params.targetZ,
  ];
  if (tool === 'move_to' || tool === 'place') {
    const inside = workspaceIsInside(goal);
    if (!inside.ok) {
      const receipt: SkillReceipt = {
        index: nextReceiptIndex,
        idempotencyKey,
        tool,
        sideEffectClass: spec.sideEffectClass,
        status: 'REJECTED_PRECONDITION',
        stateVersionBefore: verBefore,
        stateVersionAfter: verBefore,
        tDecision: state.t,
        tStamp: preObs.tStamp,
        frameAgeS: preAge === null ? null : roundNum(preAge, 3),
        reason: inside.reason,
        replayed: false,
        cached: true,
      };
      return makeNext(
        receipt,
        true,
        {
          seq: preSeq,
          lastHeartbeatT: state.t,
          workspaceRejects: state.workspaceRejects + 1,
        },
        tool === 'place' ? 'place' : 'move_to',
        goal,
        preWin,
      );
    }
  }

  // 11. Command throttling check for non-stop commands
  const cmdSig = `${tool}:${goal.map(c => c.toFixed(3)).join(',')}`;
  if (
    state.lastCmdSig === cmdSig &&
    state.lastTxT !== null &&
    state.t - state.lastTxT < SAFETY_DEFAULTS.minCmdIntervalS
  ) {
    const receipt: SkillReceipt = {
      index: nextReceiptIndex,
      idempotencyKey,
      tool,
      sideEffectClass: spec.sideEffectClass,
      status: 'REJECTED_PRECONDITION',
      stateVersionBefore: verBefore,
      stateVersionAfter: verBefore,
      tDecision: state.t,
      tStamp: preObs.tStamp,
      frameAgeS: preAge === null ? null : roundNum(preAge, 3),
      reason: 'throttled',
      replayed: false,
      cached: true,
    };
    return makeNext(
      receipt,
      true,
      {seq: preSeq, lastHeartbeatT: state.t},
      'move_to',
      null,
      preWin,
    );
  }

  // 12. Execute hardware primitive with side-effect-aware timeout recovery
  if (tool === 'recover_relocalize') {
    const nextTick = state.tick + 8;
    const nextT = roundNum(nextTick * DT_S, 4);
    const verAfter = verBefore + 1;
    const postSeq = preSeq + 1;
    const cleanParams: ControlParams = {
      ...state.params,
      locResidualM: 0.001,
      frameAgeS: Math.min(state.params.frameAgeS, 0.02),
      missingStamp: false,
    };
    const obsA = buildObservation(
      {...state, t: nextT - DT_S, tick: nextTick - 1, stateVersion: verAfter},
      preSeq,
      {
        tNow: roundNum(nextT - DT_S, 4),
        locResidualM: 0.001,
        frameAgeS: cleanParams.frameAgeS,
        missingStamp: false,
        eeVelTrue: [0, 0, 0],
      },
    );
    const obsB = buildObservation(
      {...state, t: nextT, tick: nextTick, stateVersion: verAfter},
      postSeq,
      {
        tNow: nextT,
        locResidualM: 0.001,
        frameAgeS: cleanParams.frameAgeS,
        missingStamp: false,
        eeVelTrue: [0, 0, 0],
      },
    );
    const receipt: SkillReceipt = {
      index: nextReceiptIndex,
      idempotencyKey,
      tool,
      sideEffectClass: spec.sideEffectClass,
      status: 'OK',
      stateVersionBefore: verBefore,
      stateVersionAfter: verAfter,
      tDecision: nextT,
      tStamp: obsB.tStamp,
      frameAgeS: cleanParams.frameAgeS,
      reason: 'relocalized',
      replayed: false,
      cached: true,
    };
    return makeNext(
      receipt,
      true,
      {
        t: nextT,
        tick: nextTick,
        seq: postSeq,
        stateVersion: verAfter,
        eeVelTrue: [0, 0, 0],
        lastHeartbeatT: nextT,
        lastTxT: nextT,
        lastCmdSig: cmdSig,
        params: cleanParams,
        lastBrakeInfo: computeBrakePreview(
          state.eePosTrue,
          cleanParams.frameAgeS,
          cleanParams.vCmdMps,
        ),
      },
      'relocalize',
      null,
      [obsA, obsB],
    );
  }

  if (tool === 'move_to' || tool === 'retract_safe') {
    const moveGoal: Vec3 =
      tool === 'retract_safe'
        ? [state.eePosTrue[0], state.eePosTrue[1], 0.28]
        : goal;

    if (tool === 'move_to' && state.faults.rpcTimeoutOnMove) {
      const half = vec3Add(
        state.eePosTrue,
        vec3Scale(vec3Sub(moveGoal, state.eePosTrue), 0.5),
      );
      const verAfter = verBefore + 2; // move bump + forced safe_stop bump
      const receipt: SkillReceipt = {
        index: nextReceiptIndex,
        idempotencyKey,
        tool,
        sideEffectClass: spec.sideEffectClass,
        status: 'TIMED_OUT',
        stateVersionBefore: verBefore,
        stateVersionAfter: verAfter,
        tDecision: state.t,
        tStamp: preObs.tStamp,
        frameAgeS: preAge === null ? null : roundNum(preAge, 3),
        reason: 'reversible_timeout_safe_stop:move_to',
        replayed: false,
        cached: true,
      };
      return makeNext(
        receipt,
        true,
        {
          seq: preSeq,
          stateVersion: verAfter,
          eePosTrue: half,
          eeVelTrue: [0, 0, 0],
          trail: appendTrail(state.trail, half),
          lastHeartbeatT: state.t,
          lastTxT: state.t,
          lastCmdSig: 'safe_stop',
          faults: {...state.faults, rpcTimeoutOnMove: false},
        },
        'move_to',
        moveGoal,
        preWin,
      );
    }

    const sim = simulateMotion(state, moveGoal, state.params.vCmdMps);
    const verAfter = verBefore + 1;
    const postSeq = preSeq + 1;
    const obsA = buildObservation(
      {...state, t: roundNum(sim.t - DT_S, 4), stateVersion: verAfter},
      preSeq,
      {
        tNow: roundNum(sim.t - DT_S, 4),
        eePosTrue: sim.eePosTrue,
        eeVelTrue: [0, 0, 0],
        objPosTrue: sim.objPosTrue,
      },
    );
    const obsB = buildObservation(
      {...state, t: sim.t, stateVersion: verAfter},
      postSeq,
      {
        tNow: sim.t,
        eePosTrue: sim.eePosTrue,
        eeVelTrue: [0, 0, 0],
        objPosTrue: sim.objPosTrue,
      },
    );
    const postAge = safeFrameAge(obsB.tNow, obsB.tStamp);
    const receipt: SkillReceipt = {
      index: nextReceiptIndex,
      idempotencyKey,
      tool,
      sideEffectClass: spec.sideEffectClass,
      status: 'OK',
      stateVersionBefore: verBefore,
      stateVersionAfter: verAfter,
      tDecision: sim.t,
      tStamp: obsB.tStamp,
      frameAgeS: postAge === null ? null : roundNum(postAge, 3),
      reason: 'reached',
      replayed: false,
      cached: true,
    };
    return makeNext(
      receipt,
      true,
      {
        t: sim.t,
        tick: sim.tick,
        seq: postSeq,
        stateVersion: verAfter,
        eePosTrue: sim.eePosTrue,
        eeVelTrue: [0, 0, 0],
        objPosTrue: sim.objPosTrue,
        lastBrakeInfo: sim.lastBrakeInfo,
        brakeClampEvents: sim.brakeClampEvents,
        velocityClampEvents: sim.velocityClampEvents,
        maxSpeedMps: sim.maxSpeedMps,
        trail: sim.trail,
        lastHeartbeatT: sim.t,
        lastTxT: sim.t,
        lastCmdSig: cmdSig,
      },
      tool === 'retract_safe' ? 'retract_safe' : 'move_to',
      moveGoal,
      [obsA, obsB],
    );
  }

  if (tool === 'grasp') {
    const distObj = vec3Dist(state.eePosTrue, state.objPosTrue);
    if (state.faults.rpcTimeoutOnGrasp) {
      const held = distObj <= OBJECT_NEAR_EE_MAX_M;
      const width = held ? GRIPPER_HOLD_WIDTH_M : GRIPPER_EMPTY_CLOSED_WIDTH_M;
      const force = held ? 10.0 : 0.5;
      const verAfter = verBefore + 3; // grasp physical effect + safe_stop + unknown flag
      const timeoutObs = buildObservation(
        {
          ...state,
          stateVersion: verAfter,
          gripperClosed: true,
          gripperWidthM: width,
          contactForceN: force,
          unknownState: true,
        },
        preSeq,
      );
      const receipt: SkillReceipt = {
        index: nextReceiptIndex,
        idempotencyKey,
        tool,
        sideEffectClass: spec.sideEffectClass,
        status: 'UNKNOWN_STATE',
        stateVersionBefore: verBefore,
        stateVersionAfter: verAfter,
        tDecision: state.t,
        tStamp: timeoutObs.tStamp,
        frameAgeS: preAge === null ? null : roundNum(preAge, 3),
        reason: 'irreversible_contact_timeout:grasp',
        replayed: false,
        cached: true,
      };
      return makeNext(
        receipt,
        true,
        {
          seq: preSeq,
          stateVersion: verAfter,
          gripperClosed: true,
          objHeldTrue: held,
          gripperWidthM: width,
          contactForceN: force,
          unknownState: true,
          eeVelTrue: [0, 0, 0],
          lastHeartbeatT: state.t,
          lastTxT: state.t,
          lastCmdSig: 'safe_stop',
          faults: {...state.faults, rpcTimeoutOnGrasp: false},
        },
        'grasp',
        null,
        pushWindow(state.verifierWindow, timeoutObs),
      );
    }

    // Blindly re-commanding grasp on an already-held object knocks it loose!
    if (state.gripperClosed && state.objHeldTrue) {
      const verAfter = verBefore + 1;
      const droppedObj: Vec3 = [
        state.eePosTrue[0],
        state.eePosTrue[1],
        TABLE_REST_Z_M,
      ];
      const obs = buildObservation(
        {
          ...state,
          stateVersion: verAfter,
          objPosTrue: droppedObj,
          objHeldTrue: false,
          gripperWidthM: GRIPPER_EMPTY_CLOSED_WIDTH_M,
          contactForceN: 0.3,
        },
        preSeq,
      );
      const receipt: SkillReceipt = {
        index: nextReceiptIndex,
        idempotencyKey,
        tool,
        sideEffectClass: spec.sideEffectClass,
        status: 'OK',
        stateVersionBefore: verBefore,
        stateVersionAfter: verAfter,
        tDecision: state.t,
        tStamp: obs.tStamp,
        frameAgeS: preAge === null ? null : roundNum(preAge, 3),
        reason: 'grasp_executed_already_closed',
        replayed: false,
        cached: true,
      };
      return makeNext(
        receipt,
        true,
        {
          seq: preSeq,
          stateVersion: verAfter,
          objHeldTrue: false,
          objPosTrue: droppedObj,
          gripperWidthM: GRIPPER_EMPTY_CLOSED_WIDTH_M,
          contactForceN: 0.3,
          lastHeartbeatT: state.t,
          lastTxT: state.t,
          lastCmdSig: cmdSig,
        },
        'grasp',
        null,
        pushWindow(state.verifierWindow, obs),
      );
    }

    let held = false;
    let width = GRIPPER_EMPTY_CLOSED_WIDTH_M;
    let force = 0.2;
    let slipUsed = state.faults.graspSlipArmed;
    if (distObj <= OBJECT_NEAR_EE_MAX_M) {
      if (state.faults.graspSlipArmed) {
        slipUsed = false;
        held = false;
        width = GRIPPER_EMPTY_CLOSED_WIDTH_M;
        force = 0.4;
      } else {
        held = true;
        width = GRIPPER_HOLD_WIDTH_M;
        force = 10.0;
      }
    }

    const liftTarget: Vec3 = [
      state.eePosTrue[0],
      state.eePosTrue[1],
      Math.min(WORKSPACE_ENVELOPE.zRange[1] - 0.04, state.eePosTrue[2] + 0.12),
    ];
    const liftedState: RuaSimState = {
      ...state,
      objHeldTrue: held,
      gripperClosed: true,
      gripperWidthM: width,
      contactForceN: force,
    };
    const sim = simulateMotion(liftedState, liftTarget, 0.25);
    const verAfter = verBefore + 1;
    const postSeq = preSeq + 1;
    const obsA = buildObservation(
      {...liftedState, t: roundNum(sim.t - DT_S, 4), stateVersion: verAfter},
      preSeq,
      {
        tNow: roundNum(sim.t - DT_S, 4),
        eePosTrue: sim.eePosTrue,
        eeVelTrue: [0, 0, 0],
        objPosTrue: sim.objPosTrue,
      },
    );
    const obsB = buildObservation(
      {...liftedState, t: sim.t, stateVersion: verAfter},
      postSeq,
      {
        tNow: sim.t,
        eePosTrue: sim.eePosTrue,
        eeVelTrue: [0, 0, 0],
        objPosTrue: sim.objPosTrue,
      },
    );
    const postAge = safeFrameAge(obsB.tNow, obsB.tStamp);
    const receipt: SkillReceipt = {
      index: nextReceiptIndex,
      idempotencyKey,
      tool,
      sideEffectClass: spec.sideEffectClass,
      status: 'OK',
      stateVersionBefore: verBefore,
      stateVersionAfter: verAfter,
      tDecision: sim.t,
      tStamp: obsB.tStamp,
      frameAgeS: postAge === null ? null : roundNum(postAge, 3),
      reason: 'grasp_executed',
      replayed: false,
      cached: true,
    };
    return makeNext(
      receipt,
      true,
      {
        t: sim.t,
        tick: sim.tick,
        seq: postSeq,
        stateVersion: verAfter,
        eePosTrue: sim.eePosTrue,
        eeVelTrue: [0, 0, 0],
        objPosTrue: sim.objPosTrue,
        objHeldTrue: held,
        gripperClosed: true,
        gripperWidthM: width,
        contactForceN: force,
        lastBrakeInfo: sim.lastBrakeInfo,
        brakeClampEvents: sim.brakeClampEvents,
        velocityClampEvents: sim.velocityClampEvents,
        maxSpeedMps: sim.maxSpeedMps,
        trail: sim.trail,
        lastHeartbeatT: sim.t,
        lastTxT: sim.t,
        lastCmdSig: cmdSig,
        faults: {...state.faults, graspSlipArmed: slipUsed},
      },
      'grasp',
      null,
      [obsA, obsB],
    );
  }

  // place (irreversible_contact)
  const sim = simulateMotion(state, goal, 0.25);
  if (state.faults.rpcTimeoutOnPlace) {
    const releasedObj: Vec3 = state.objHeldTrue
      ? [sim.eePosTrue[0], sim.eePosTrue[1], TABLE_REST_Z_M]
      : sim.objPosTrue;
    const verAfter = verBefore + 3;
    const timeoutObs = buildObservation(
      {
        ...state,
        t: sim.t,
        stateVersion: verAfter,
        eePosTrue: sim.eePosTrue,
        objPosTrue: releasedObj,
        objHeldTrue: false,
        gripperClosed: false,
        gripperWidthM: GRIPPER_OPEN_WIDTH_M,
        contactForceN: 0,
        unknownState: true,
      },
      preSeq,
    );
    const receipt: SkillReceipt = {
      index: nextReceiptIndex,
      idempotencyKey,
      tool,
      sideEffectClass: spec.sideEffectClass,
      status: 'UNKNOWN_STATE',
      stateVersionBefore: verBefore,
      stateVersionAfter: verAfter,
      tDecision: sim.t,
      tStamp: timeoutObs.tStamp,
      frameAgeS: preAge === null ? null : roundNum(preAge, 3),
      reason: 'irreversible_contact_timeout:place',
      replayed: false,
      cached: true,
    };
    return makeNext(
      receipt,
      true,
      {
        t: sim.t,
        tick: sim.tick,
        seq: preSeq,
        stateVersion: verAfter,
        eePosTrue: sim.eePosTrue,
        eeVelTrue: [0, 0, 0],
        objPosTrue: releasedObj,
        objHeldTrue: false,
        gripperClosed: false,
        gripperWidthM: GRIPPER_OPEN_WIDTH_M,
        contactForceN: 0,
        unknownState: true,
        trail: sim.trail,
        lastHeartbeatT: sim.t,
        lastTxT: sim.t,
        lastCmdSig: 'safe_stop',
        faults: {...state.faults, rpcTimeoutOnPlace: false},
      },
      'place',
      goal,
      pushWindow(state.verifierWindow, timeoutObs),
    );
  }

  const releasedObj: Vec3 = state.objHeldTrue
    ? [sim.eePosTrue[0], sim.eePosTrue[1], TABLE_REST_Z_M]
    : sim.objPosTrue;
  const verAfter = verBefore + 1;
  const postSeq = preSeq + 1;
  const obsA = buildObservation(
    {
      ...state,
      t: roundNum(sim.t - DT_S, 4),
      stateVersion: verAfter,
      eePosTrue: sim.eePosTrue,
      eeVelTrue: [0, 0, 0],
      objPosTrue: releasedObj,
      objHeldTrue: false,
      gripperClosed: false,
      gripperWidthM: GRIPPER_OPEN_WIDTH_M,
      contactForceN: 0,
    },
    preSeq,
  );
  const obsB = buildObservation(
    {
      ...state,
      t: sim.t,
      stateVersion: verAfter,
      eePosTrue: sim.eePosTrue,
      eeVelTrue: [0, 0, 0],
      objPosTrue: releasedObj,
      objHeldTrue: false,
      gripperClosed: false,
      gripperWidthM: GRIPPER_OPEN_WIDTH_M,
      contactForceN: 0,
    },
    postSeq,
  );
  const postAge = safeFrameAge(obsB.tNow, obsB.tStamp);
  const receipt: SkillReceipt = {
    index: nextReceiptIndex,
    idempotencyKey,
    tool,
    sideEffectClass: spec.sideEffectClass,
    status: 'OK',
    stateVersionBefore: verBefore,
    stateVersionAfter: verAfter,
    tDecision: sim.t,
    tStamp: obsB.tStamp,
    frameAgeS: postAge === null ? null : roundNum(postAge, 3),
    reason: 'released',
    replayed: false,
    cached: true,
  };
  return makeNext(
    receipt,
    true,
    {
      t: sim.t,
      tick: sim.tick,
      seq: postSeq,
      stateVersion: verAfter,
      eePosTrue: sim.eePosTrue,
      eeVelTrue: [0, 0, 0],
      objPosTrue: releasedObj,
      objHeldTrue: false,
      gripperClosed: false,
      gripperWidthM: GRIPPER_OPEN_WIDTH_M,
      contactForceN: 0,
      lastBrakeInfo: sim.lastBrakeInfo,
      brakeClampEvents: sim.brakeClampEvents,
      velocityClampEvents: sim.velocityClampEvents,
      maxSpeedMps: sim.maxSpeedMps,
      trail: sim.trail,
      lastHeartbeatT: sim.t,
      lastTxT: sim.t,
      lastCmdSig: cmdSig,
    },
    'place',
    goal,
    [obsA, obsB],
  );
}

/**
 * Execute one deterministic step tailored to the current scenario and live state,
 * so readers can step through guardrails, faults, and verifier recovery cleanly.
 */
export function runScenarioStep(state: RuaSimState): RuaSimState {
  const s = state.stepIndex;

  if (state.scenario === 'workspace_violation') {
    return {
      ...executeToolCall(state, 'move_to', {
        explicitTarget: [
          state.params.targetX,
          state.params.targetY,
          state.params.targetZ,
        ],
      }),
      stepIndex: s + 1,
    };
  }

  if (state.scenario === 'velocity_spike') {
    return {
      ...executeToolCall(state, 'move_to', {
        explicitTarget: [
          state.params.targetX,
          state.params.targetY,
          state.params.targetZ,
        ],
      }),
      stepIndex: s + 1,
    };
  }

  if (state.scenario === 'stale_frame') {
    if (s === 0) {
      return {...executeToolCall(state, 'move_to'), stepIndex: 1};
    }
    if (s === 1) {
      return {...executeToolCall(state, 'get_observation'), stepIndex: 2};
    }
    if (s === 2) {
      return {...executeToolCall(state, 'recover_relocalize'), stepIndex: 3};
    }
    return {...executeToolCall(state, 'move_to'), stepIndex: s + 1};
  }

  if (state.scenario === 'loc_drift') {
    if (s === 0) {
      return {...executeToolCall(state, 'move_to'), stepIndex: 1};
    }
    if (s === 1) {
      return {...executeToolCall(state, 'recover_relocalize'), stepIndex: 2};
    }
    return {...executeToolCall(state, 'move_to'), stepIndex: s + 1};
  }

  if (state.scenario === 'estop_replay') {
    if (s === 0) {
      return {...executeToolCall(state, 'reset_estop'), stepIndex: 1};
    }
    if (s === 1) {
      const fresh = updateParams(state, {reuseIdempotencyKey: false});
      return {...executeToolCall(fresh, 'reset_estop'), stepIndex: 2};
    }
    return {...executeToolCall(state, 'get_observation'), stepIndex: s + 1};
  }

  if (state.scenario === 'duplicate_dispatch') {
    if (s === 0) {
      return {...executeToolCall(state, 'move_to'), stepIndex: 1};
    }
    const fresh = updateParams(state, {
      reuseIdempotencyKey: false,
      targetX: BIN_TARGET_POS[0],
      targetY: BIN_TARGET_POS[1],
      targetZ: GRASP_Z_M,
    });
    return {...executeToolCall(fresh, 'place'), stepIndex: s + 1};
  }

  if (state.scenario === 'rpc_timeout') {
    if (s === 0) {
      return {...executeToolCall(state, 'grasp'), stepIndex: 1};
    }
    if (s === 1) {
      return {...executeToolCall(state, 'move_to'), stepIndex: 2};
    }
    if (s === 2) {
      return {...executeToolCall(state, 'resolve_unknown_state'), stepIndex: 3};
    }
    if (s === 3) {
      return {...executeToolCall(state, 'retract_safe'), stepIndex: 4};
    }
    return {
      ...executeToolCall(state, 'place', {explicitTarget: BIN_TARGET_POS}),
      stepIndex: s + 1,
    };
  }

  if (state.scenario === 'grasp_slip') {
    if (s === 0) {
      return {...executeToolCall(state, 'grasp'), stepIndex: 1};
    }
    if (s === 1) {
      return {
        ...executeToolCall(state, 'place', {explicitTarget: CUBE_START_POS}),
        stepIndex: 2,
      };
    }
    if (s === 2) {
      return {...executeToolCall(state, 'grasp'), stepIndex: 3};
    }
    return {
      ...executeToolCall(state, 'place', {explicitTarget: BIN_TARGET_POS}),
      stepIndex: s + 1,
    };
  }

  if (state.scenario === 'watchdog_timeout') {
    if (s === 0) {
      return {...executeToolCall(state, 'move_to'), stepIndex: 1};
    }
    if (s === 1) {
      const acked = updateParams(state, {
        operatorAck: true,
        reuseIdempotencyKey: false,
      });
      return {...executeToolCall(acked, 'reset_estop'), stepIndex: 2};
    }
    return {...executeToolCall(state, 'get_observation'), stepIndex: s + 1};
  }

  // nominal pick-and-place sequence
  if (s === 0) {
    return {...executeToolCall(state, 'get_observation'), stepIndex: 1};
  }
  if (s === 1) {
    return {
      ...executeToolCall(state, 'move_to', {explicitTarget: CUBE_START_POS}),
      stepIndex: 2,
    };
  }
  if (s === 2) {
    return {...executeToolCall(state, 'grasp'), stepIndex: 3};
  }
  if (s === 3) {
    return {
      ...executeToolCall(state, 'place', {explicitTarget: BIN_TARGET_POS}),
      stepIndex: 4,
    };
  }
  return {...executeToolCall(state, 'retract_safe'), stepIndex: s + 1};
}
