// JavaScript port of controller_skills.py (Phase 1 + Phase 2 Petoi Quaddle skills + 52D Residual PPO).
// Joint-only control: writes only the 4 driven thigh position targets (data.ctrl[0..3]),
// clipped to [-1.2, 1.2] rad with slew-rate limits. Never writes base state or external forces.

const clip = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const wrapAngle = rad => Math.atan2(Math.sin(rad), Math.cos(rad));

export const ACTUATOR_SIGNS = [1, -1, -1, 1];
export const THIGH_JOINT_NAMES = ['left_front_thigh', 'right_front_thigh', 'right_back_thigh', 'left_back_thigh'];

export const RL_LOCOMOTION_TOKENS = [
  'kup',
  'kwkF',
  'kbkF',
  'kwkL',
  'kwkR',
  'kbkL',
  'kbkR',
  'kvtL',
  'kvtR',
  'kcrF',
  'kcrL',
  'kcrR',
  'ktrF',
  'ktrL',
  'ktrR',
  'ksideL',
  'ksideR',
];

export const DEFAULT_COMMAND_SPECS = {
  kup: [0.000, 0.000, 0.00, 0.046],
  calib: [0.000, 0.000, 0.00, 0.041],
  krest: [0.000, 0.000, 0.00, 0.029],
  kpd: [0.000, 0.000, 0.00, 0.027],
  khi: [0.000, 0.000, 0.00, 0.041],
  body_pose: [0.000, 0.000, 0.00, 0.041],
  kwkF: [0.072, 0.000, 0.00, 0.046],
  kbkF: [-0.090, 0.000, 0.00, 0.046],
  kwkL: [0.068, 0.000, 0.28, 0.046],
  kwkR: [0.055, 0.000, -0.30, 0.046],
  kbkL: [-0.068, 0.000, 0.10, 0.046],
  kbkR: [-0.072, 0.000, -0.14, 0.046],
  kvtL: [0.000, 0.000, 1.10, 0.046],
  kvtR: [0.000, 0.000, -1.35, 0.046],
  kcrF: [0.070, 0.000, 0.00, 0.039],
  kcrL: [0.046, 0.000, 0.10, 0.039],
  kcrR: [0.058, 0.000, -0.10, 0.039],
  ktrF: [0.090, 0.000, 0.00, 0.041],
  ktrL: [0.060, 0.000, 0.42, 0.044],
  ktrR: [0.085, 0.000, -0.58, 0.044],
  ksideL: [0.000, 0.022, 0.00, 0.045],
  ksideR: [0.000, -0.036, 0.00, 0.043],
};

export function bodyYaw(data, bodyId) {
  const r = bodyId * 9;
  return Math.atan2(data.xmat[r + 3], data.xmat[r]);
}

export function bodyPitchRoll(data, bodyId) {
  const r = bodyId * 9;
  // Local body frame: forward = -body_Y (+pitch nose up), left = +body_X (+roll left side up).
  const fwdZ = -data.xmat[r + 7];
  const leftZ = data.xmat[r + 6];
  return [
    Math.asin(clip(fwdZ, -1, 1)),
    Math.asin(clip(leftZ, -1, 1)),
  ];
}

// Exact JS equivalent of MuJoCo's mj_objectVelocity(model, data, mjOBJ_BODY, bodyId, vel6, flg_local=1).
// Uses body inertial frame (xipos / ximat) + subtree_com + cvel to match Python bit-for-bit.
export function bodyLocalVelocity(model, data, bodyId) {
  const rootId = model.body_rootid[bodyId];
  const c = bodyId * 6;
  const wW0 = data.cvel[c], wW1 = data.cvel[c + 1], wW2 = data.cvel[c + 2];
  const vC0 = data.cvel[c + 3], vC1 = data.cvel[c + 4], vC2 = data.cvel[c + 5];
  const ip = bodyId * 3, sc = rootId * 3;
  const d0 = data.xipos[ip] - data.subtree_com[sc];
  const d1 = data.xipos[ip + 1] - data.subtree_com[sc + 1];
  const d2 = data.xipos[ip + 2] - data.subtree_com[sc + 2];
  const vW0 = vC0 + (wW1 * d2 - wW2 * d1);
  const vW1 = vC1 + (wW2 * d0 - wW0 * d2);
  const vW2 = vC2 + (wW0 * d1 - wW1 * d0);
  const m = bodyId * 9;
  const xim = data.ximat;
  const wLoc0 = xim[m] * wW0 + xim[m + 3] * wW1 + xim[m + 6] * wW2;
  const wLoc1 = xim[m + 1] * wW0 + xim[m + 4] * wW1 + xim[m + 7] * wW2;
  const wLoc2 = xim[m + 2] * wW0 + xim[m + 5] * wW1 + xim[m + 8] * wW2;
  const vRaw0 = xim[m] * vW0 + xim[m + 3] * vW1 + xim[m + 6] * vW2;
  const vRaw1 = xim[m + 1] * vW0 + xim[m + 4] * vW1 + xim[m + 7] * vW2;
  const vRaw2 = xim[m + 2] * vW0 + xim[m + 5] * vW1 + xim[m + 8] * vW2;
  return [
    [vRaw0, -vRaw1, vRaw2],
    [wLoc0, wLoc1, wLoc2],
  ];
}

function evalWaveform(phase, waveform, sweepFraction, harmonic, dwell) {
  const cycle = ((phase / (2 * Math.PI)) % 1 + 1) % 1;
  if (Array.isArray(dwell) && dwell.length === 2) {
    const d0 = Number(dwell[0]);
    const d1 = Number(dwell[1]);
    const sweep = Math.max(0.05, 0.5 - 0.5 * (d0 + d1));
    if (cycle < d0) return 1;
    if (cycle < d0 + sweep) return Math.cos((Math.PI * (cycle - d0)) / sweep);
    if (cycle < d0 + sweep + d1) return -1;
    const rem = Math.max(1e-6, 1 - (d0 + sweep + d1));
    return Math.cos(Math.PI + (Math.PI * (cycle - (d0 + sweep + d1))) / rem);
  }
  if (waveform === 'cosine_duty') {
    const duty = clip(sweepFraction, 0.15, 0.85);
    const phi = cycle < duty
      ? (Math.PI * cycle) / duty
      : Math.PI + (Math.PI * (cycle - duty)) / (1 - duty);
    return Math.cos(phi);
  }
  return (Math.sin(phase) + harmonic * Math.sin(2 * phase)) / (1 + Math.abs(harmonic));
}

export class SkillController {
  constructor(library, bodyId, controlHz = 100, options = {}) {
    if (!library || !library.skills) throw new Error('Invalid Quaddle skill library');
    this.library = library;
    this.skills = {...library.skills};
    if (!this.skills.krc) {
      this.skills.krc = {kind: 'recovery', slew_rad_s: 5.5, low_posture: false};
    }
    this.supportU = Array.isArray(library.support_u) && library.support_u.length === 4
      ? library.support_u.map(Number)
      : [0.2, 0.2, -0.4, -0.4];
    this.bodyId = bodyId;
    this.controlHz = controlHz;
    this.dt = 1 / controlHz;
    this.gyroEnabled = true;

    this.qids = Array.isArray(options.qids) && options.qids.length === 4 ? options.qids.map(Number) : null;
    this.vids = Array.isArray(options.vids) && options.vids.length === 4 ? options.vids.map(Number) : null;
    this.residualPolicy = null;
    this.residualScale = 0.12;
    this.residualEnabled = true;
    this.rlTokens = [...RL_LOCOMOTION_TOKENS];
    this.rlTokenIndex = new Map(this.rlTokens.map((t, i) => [t, i]));
    this.commandSpecs = {...DEFAULT_COMMAND_SPECS};
    this._obsBuffer = new Float32Array(52);
    if (options.residualPolicy) {
      this.setResidualPolicy(options.residualPolicy, options.residualConfig ?? null);
    }
    if (options.residualEnabled !== undefined) {
      this.residualEnabled = Boolean(options.residualEnabled);
    }
    this.reset();
  }

  get supportedTokens() {
    return Object.keys(this.skills);
  }

  get hasResidualPolicy() {
    return typeof this.residualPolicy === 'function';
  }

  get residualActive() {
    return Boolean(this.hasResidualPolicy && this.residualEnabled && this.rlTokenIndex.has(this.token));
  }

  setResidualPolicy(policyFn, config = null) {
    this.residualPolicy = typeof policyFn === 'function' ? policyFn : null;
    if (config) {
      if (Number.isFinite(Number(config.residualScale))) {
        this.residualScale = Number(config.residualScale);
      }
      if (Array.isArray(config.tokens) && config.tokens.length === 17) {
        this.rlTokens = config.tokens.map(String);
        this.rlTokenIndex = new Map(this.rlTokens.map((t, i) => [t, i]));
      }
      if (config.commandSpecs && typeof config.commandSpecs === 'object') {
        this.commandSpecs = {...DEFAULT_COMMAND_SPECS, ...config.commandSpecs};
      }
    }
  }

  setResidualEnabled(enabled) {
    this.residualEnabled = Boolean(enabled);
    if (!this.residualEnabled) {
      this.prevResidual.fill(0);
    }
  }

  reset(initialCtrl = null) {
    this.token = 'kup';
    this.bodyPose = [0, 0];
    this.lastTime = -1;
    this.tick = -1;
    this.cmdStartTime = 0;
    this.gaitTime = 0;
    this.phaseAngle = 0;
    this.stageUntil = 0;
    this.headingRef = 0;
    this.headingIntegral = 0;
    this.currentTarget = initialCtrl
      ? Float64Array.from(initialCtrl.slice(0, 4))
      : new Float64Array(4);
    this.baseTarget = Float64Array.from(this.currentTarget);
    this.prevResidual = new Float64Array(4);
    this.inTransition = 0;
    this.activeSkillFinished = false;
    this.recoveryStatus = 'idle';
    this.recPlan = [];
    this.recSettledS = 0;
  }

  syncFromCtrl(ctrl, now = 0) {
    for (let i = 0; i < 4; i++) {
      const clamped = clip(Number(ctrl[i] ?? 0), -1.2, 1.2);
      this.currentTarget[i] = clamped;
      this.baseTarget[i] = clamped;
    }
    this.prevResidual.fill(0);
    this.inTransition = 0;
    this.lastTime = now;
    this.tick = Math.floor(now * this.controlHz + 1e-8);
  }

  setCommand(token, data = null, bodyPose = [0, 0]) {
    if (!this.skills[token]) return false;
    const now = data ? Number(data.time) : Math.max(0, this.lastTime);
    if (token === 'body_pose') {
      this.bodyPose = [
        clip(Number(bodyPose?.[0] ?? 0), -1, 1),
        clip(Number(bodyPose?.[1] ?? 0), -1, 1),
      ];
      if (this.token === 'body_pose') return true;
    } else {
      this.bodyPose = [0, 0];
      if (token === this.token && !this.activeSkillFinished && token !== 'krc') {
        return true;
      }
    }

    const prevSpec = this.skills[this.token] ?? {};
    const nextSpec = this.skills[token];
    const leavingLow = Boolean(prevSpec.low_posture);
    const enteringGait = nextSpec.kind === 'gait';

    this.token = token;
    this.cmdStartTime = now;
    this.gaitTime = 0;
    this.activeSkillFinished = false;
    this.headingIntegral = 0;
    if (data) this.headingRef = bodyYaw(data, this.bodyId);

    if (nextSpec.kind === 'recovery') {
      this._planRecovery(data);
    } else {
      this.recoveryStatus = 'idle';
    }

    if (leavingLow && enteringGait) {
      this.stageUntil = now + 0.55;
    } else if (prevSpec.kind === 'gait' && enteringGait) {
      this.stageUntil = now + 0.15;
    } else {
      this.stageUntil = now;
    }
    return true;
  }

  buildRlObservation(model, data) {
    if (!this.qids || !this.vids) {
      throw new Error('Thigh joint indices (qids/vids) are required for 52D RL observation');
    }
    const obs = this._obsBuffer;
    obs.fill(0);
    const r = this.bodyId * 9;
    // [0..2]: projected gravity = rot.T @ [0, 0, -1]
    obs[0] = -data.xmat[r + 6];
    obs[1] = -data.xmat[r + 7];
    obs[2] = -data.xmat[r + 8];
    // [3..8]: local linear velocity / 0.10 and local angular velocity / 5.0
    const [vLoc, wLoc] = bodyLocalVelocity(model, data, this.bodyId);
    obs[3] = vLoc[0] / 0.10;
    obs[4] = vLoc[1] / 0.10;
    obs[5] = vLoc[2] / 0.10;
    obs[6] = wLoc[0] / 5.0;
    obs[7] = wLoc[1] / 5.0;
    obs[8] = wLoc[2] / 5.0;
    // [9..16]: driven thigh qpos and qvel / 10.0
    for (let i = 0; i < 4; i++) {
      obs[9 + i] = data.qpos[this.qids[i]];
      obs[13 + i] = data.qvel[this.vids[i]] / 10.0;
    }
    // [17..24]: prev_residual and base_target
    for (let i = 0; i < 4; i++) {
      obs[17 + i] = this.prevResidual[i];
      obs[21 + i] = this.baseTarget[i];
    }
    // [25..28]: phase sin/cos, is_gait, in_transition
    const isGait = this.skills[this.token]?.kind === 'gait' ? 1.0 : 0.0;
    obs[25] = Math.sin(this.phaseAngle);
    obs[26] = Math.cos(this.phaseAngle);
    obs[27] = isGait;
    obs[28] = this.inTransition;
    // [29..34]: 6D command kinematics + body pose
    const spec = this.commandSpecs[this.token] ?? this.commandSpecs.kup ?? [0, 0, 0, 0.046];
    const rx = this.token === 'body_pose' ? this.bodyPose[0] : 0.0;
    const ry = this.token === 'body_pose' ? this.bodyPose[1] : 0.0;
    obs[29] = spec[0] / 0.10;
    obs[30] = spec[1] / 0.05;
    obs[31] = spec[2] / 0.50;
    obs[32] = (spec[3] - 0.04) / 0.02;
    obs[33] = ry;
    obs[34] = rx;
    // [35..51]: 17D RL locomotion token one-hot
    const idx = this.rlTokenIndex.get(this.token) ?? 0;
    obs[35 + idx] = 1.0;
    return Float32Array.from(obs);
  }

  _planRecovery(data) {
    this.recSettledS = 0;
    if (!data) {
      this.recoveryStatus = 'normal_stand';
      this.recPlan = [[0.50, [...this.supportU]]];
      return;
    }
    const up = data.xmat[this.bodyId * 9 + 8];
    const [pitch, roll] = bodyPitchRoll(data, this.bodyId);
    const pDeg = (pitch * 180) / Math.PI;
    const rDeg = (roll * 180) / Math.PI;
    const z = data.qpos[2];

    if (up < -0.5) {
      // Geometrically unreachable under scene.xml's +/-1.2 rad clamp (min wheel tip z = 11.3 mm > 0).
      this.recoveryStatus = 'unreachable_supine';
      this.recPlan = [[0.50, [0, 0, 0, 0]]];
    } else if (pDeg > 20) {
      this.recoveryStatus = 'recovering_butt_sit';
      this.recPlan = [
        [0.32, [-1.05, -1.05, 1.15, 1.15]],
        [0.35, [0.35, 0.35, 0.25, 0.25]],
        [0.55, [...this.supportU]],
      ];
    } else if (pDeg < -20) {
      this.recoveryStatus = 'recovering_nose_down';
      this.recPlan = [
        [0.35, [1.10, 1.10, -0.50, -0.50]],
        [0.55, [...this.supportU]],
      ];
    } else if (Math.abs(rDeg) > 14) {
      this.recoveryStatus = 'recovering_side_slump';
      this.recPlan = [
        [0.35, [0.40, 0.40, -0.45, -0.45]],
        [0.55, [...this.supportU]],
      ];
    } else if (z < 0.036) {
      this.recoveryStatus = 'recovering_belly_flat';
      this.recPlan = [
        [0.35, [0.55, 0.55, -0.45, -0.45]],
        [0.55, [...this.supportU]],
      ];
    } else {
      this.recoveryStatus = 'normal_stand';
      this.recPlan = [[0.45, [...this.supportU]]];
    }
  }

  _stepRecovery(data, elapsed, slew) {
    if (this.recoveryStatus === 'unreachable_supine') {
      this.activeSkillFinished = true;
      return {u: [0, 0, 0, 0], slew: 3.0};
    }
    let tAcc = 0;
    let prevU = this.supportU;
    for (const [dur, tgt] of this.recPlan) {
      if (elapsed < tAcc + dur) {
        const frac = clip((elapsed - tAcc) / Math.max(1e-6, dur), 0, 1);
        const s = frac * frac * (3 - 2 * frac);
        return {
          u: [0, 1, 2, 3].map(i => (1 - s) * prevU[i] + s * tgt[i]),
          slew,
        };
      }
      tAcc += dur;
      prevU = tgt;
    }
    const up = data.xmat[this.bodyId * 9 + 8];
    const z = data.qpos[2];
    if (up > 0.95 && z > 0.042) {
      this.recSettledS += this.dt;
      if (this.recSettledS >= 0.25) {
        this.recoveryStatus = 'recovered';
        this.activeSkillFinished = true;
        this.token = 'kup';
        this.cmdStartTime = Number(data.time);
      }
    }
    return {u: [...this.supportU], slew: 3.0};
  }

  _computeBaseU(data, now) {
    const spec = this.skills[this.token];
    const kind = spec.kind;
    const elapsed = Math.max(0, now - this.cmdStartTime);

    if (now < this.stageUntil) {
      this.inTransition = 1;
      return {u: [...this.supportU], slew: 3.2};
    }
    this.inTransition = 0;

    if (kind === 'posture') {
      return {
        u: spec.u_target.map(Number),
        slew: Number(spec.slew_rad_s ?? 3.0),
      };
    }

    if (kind === 'recovery') {
      return this._stepRecovery(data, elapsed, Number(spec.slew_rad_s ?? 5.5));
    }

    if (kind === 'body_pose') {
      const base = spec.base_u.map(Number);
      const [rx, ry] = this.bodyPose;
      const pf = Number(spec.pitch_front_gain) * ry;
      const pb = Number(spec.pitch_back_gain) * ry;
      const rl = Number(spec.roll_left_gain) * rx;
      const rr = Number(spec.roll_right_gain) * rx;
      const offsets = [pf + rl, pf + rr, pb + rr, pb + rl];
      return {
        u: [0, 1, 2, 3].map(i => clip(base[i] + offsets[i], -1.15, 1.15)),
        slew: Number(spec.slew_rad_s ?? 3.5),
      };
    }

    if (kind === 'keyframe') {
      let tAcc = 0;
      let prevU = this.supportU;
      for (const kf of spec.keyframes) {
        const dur = Number(kf.duration_s);
        const tgt = kf.u_target.map(Number);
        if (elapsed < tAcc + dur) {
          const frac = clip((elapsed - tAcc) / Math.max(1e-6, dur), 0, 1);
          const s = frac * frac * (3 - 2 * frac);
          return {
            u: [0, 1, 2, 3].map(i => (1 - s) * prevU[i] + s * tgt[i]),
            slew: Number(spec.slew_rad_s ?? 4.5),
          };
        }
        tAcc += dur;
        prevU = tgt;
      }
      this.activeSkillFinished = true;
      const autoRet = spec.auto_return;
      if (autoRet && this.skills[autoRet]) {
        this.token = autoRet;
        this.cmdStartTime = now;
        return {u: [...this.supportU], slew: 3.0};
      }
      return {u: [...prevU], slew: Number(spec.slew_rad_s ?? 3.0)};
    }

    if (kind === 'gait') {
      const freq = Number(spec.frequency_hz);
      this.gaitTime += this.dt;
      this.phaseAngle = (this.phaseAngle + 2 * Math.PI * freq * this.dt) % (2 * Math.PI);
      const rampS = Math.max(0.05, Number(spec.ramp_seconds ?? 0.55));
      const ramp = Math.min(1, this.gaitTime / rampS);
      const rampSmooth = ramp * ramp * (3 - 2 * ramp);

      const amps = spec.amplitude_rad;
      const biases = spec.bias_rad;
      const phases = spec.phase_rad;
      const waveformName = spec.waveform ?? 'cosine_duty';
      const sweepFraction = Number(spec.sweep_fraction ?? 0.5);
      const harmonic = Number(spec.harmonic ?? 0);
      const dwell = spec.endpoint_dwell ?? null;

      let steer = 0;
      const hMode = spec.heading_mode ?? 'hold';
      if (this.gyroEnabled && (hMode === 'hold' || hMode === 'turn_rate')) {
        const yaw = bodyYaw(data, this.bodyId);
        if (hMode === 'turn_rate') {
          const rate = Number(spec.target_yaw_rate_rad_s ?? 0);
          this.headingRef = wrapAngle(this.headingRef + rate * this.dt);
        }
        const hErr = wrapAngle(yaw - this.headingRef);
        const ki = Number(spec.heading_ki ?? 0);
        if (ki > 0) {
          this.headingIntegral = clip(this.headingIntegral + ki * hErr * this.dt, -0.25, 0.25);
        }
        const kp = Number(spec.heading_kp ?? 0);
        const kd = Number(spec.heading_kd ?? 0);
        const slim = Number(spec.steering_limit ?? 0.25);
        steer = clip(kp * hErr + this.headingIntegral + kd * data.qvel[5], -slim, slim);
      }

      const profile = spec.steering_profile ?? 'amplitude';
      const steerSign = Number(spec.steering_sign ?? 1);
      const u = new Array(4);
      for (let i = 0; i < 4; i++) {
        const w = evalWaveform(this.phaseAngle + Number(phases[i]), waveformName, sweepFraction, harmonic, dwell);
        const uGait = profile === 'bias'
          ? Number(biases[i]) + steerSign * steer * ACTUATOR_SIGNS[i] + Number(amps[i]) * w
          : Number(biases[i]) + Number(amps[i]) * (1 + steerSign * steer * ACTUATOR_SIGNS[i]) * w;
        u[i] = (1 - rampSmooth) * this.supportU[i] + rampSmooth * uGait;
      }
      return {u, slew: Number(spec.max_target_speed_rad_s ?? 6.5)};
    }

    throw new Error(`Unknown skill kind: ${kind}`);
  }

  stepControl(data, residualAction = null) {
    const now = Number(data.time);
    const {u, slew} = this._computeBaseU(data, now);
    const maxDelta = slew * this.dt;
    for (let i = 0; i < 4; i++) {
      const physBase = clip(ACTUATOR_SIGNS[i] * u[i], -1.2, 1.2);
      this.baseTarget[i] = physBase;
      const res = residualAction ? clip(Number(residualAction[i]), -1, 1) : 0;
      const desired = clip(physBase + this.residualScale * res, -1.2, 1.2);
      const next = clip(this.currentTarget[i] + clip(desired - this.currentTarget[i], -maxDelta, maxDelta), -1.2, 1.2);
      this.currentTarget[i] = next;
      this.prevResidual[i] = res;
      data.ctrl[i] = next;
    }
    this.lastTime = now;
  }

  update(data) {
    const now = Number(data.time);
    if (now < this.lastTime) this.reset(data.ctrl);
    const tick = Math.floor(now * this.controlHz + 1e-8);
    if (tick !== this.tick) {
      this.tick = tick;
      this.stepControl(data, null);
    } else {
      for (let i = 0; i < 4; i++) data.ctrl[i] = this.currentTarget[i];
    }
  }

  async updateAsync(model, data, mj) {
    const now = Number(data.time);
    if (now < this.lastTime) this.reset(data.ctrl);
    const tick = Math.floor(now * this.controlHz + 1e-8);
    if (tick !== this.tick) {
      this.tick = tick;
      let res = null;
      if (this.residualActive) {
        mj.mj_forward(model, data);
        const obs = this.buildRlObservation(model, data);
        const raw = await this.residualPolicy(obs);
        if (!raw || raw.length !== 4 || !Array.from(raw).every(Number.isFinite)) {
          throw new Error('Residual PPO policy returned invalid action');
        }
        res = raw;
      }
      this.stepControl(data, res);
    } else {
      for (let i = 0; i < 4; i++) data.ctrl[i] = this.currentTarget[i];
    }
  }
}
