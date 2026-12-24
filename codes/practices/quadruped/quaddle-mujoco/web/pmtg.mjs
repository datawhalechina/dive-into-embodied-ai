// JavaScript port of train_pmtg_ppo.py: Zero-freeze continuous velocity PMTG +
// 50 Hz high-authority (±0.42 rad) closed-loop PPO for Petoi Quaddle.
// Joint-only control: writes only data.ctrl[0..3] clipped to [-1.2, 1.2] rad with
// EMA low-pass filtering and slew limits. Never writes base state or external forces.

const clip = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const TWO_PI = 2 * Math.PI;

function evalPrimitive(phi, prim, ampMod = null) {
  const out = new Float64Array(4);
  for (let i = 0; i < 4; i++) {
    const ph = phi + prim.phase[i];
    let w;
    if (prim.waveform === 'cosine_duty') {
      const duty = clip(prim.duty, 0.15, 0.85);
      const cycle = ((ph / TWO_PI) % 1 + 1) % 1;
      const angle = cycle < duty
        ? (Math.PI * cycle) / duty
        : Math.PI + (Math.PI * (cycle - duty)) / (1 - duty);
      w = Math.cos(angle);
    } else {
      const harm = prim.harmonic ?? 0;
      w = (Math.sin(ph) + harm * Math.sin(2 * ph)) / (1 + Math.abs(harm));
    }
    const amp = ampMod ? prim.amp[i] * ampMod[i] : prim.amp[i];
    out[i] = prim.bias[i] + amp * w;
  }
  return out;
}

export function continuousBase(cmd, phi, config) {
  const vx = cmd[0];
  const vy = cmd[1];
  const wz = cmd[2];
  const signs = config.actuatorSigns;
  const support = config.supportU;
  const prims = config.primitives;
  const fwdPrim = prims.dogWalk ?? prims.kslide;

  let wf = vx > 0.008 ? clip(Math.pow(Math.max(0, vx) / 0.13, 0.45), 0, 1) : 0;
  let wb = vx < -0.008 ? clip(Math.pow(Math.max(0, -vx) / 0.105, 0.55), 0, 1) : 0;
  let wsl = clip(vy / 0.045, 0, 1);
  let wsr = clip(-vy / 0.045, 0, 1);

  const transW = clip(wf + wb + wsl + wsr, 0, 1);
  const spinGate = 1 - 0.50 * transW;
  let wl = clip(wz / 1.15, 0, 1) * spinGate;
  let wr = clip(-wz / 1.15, 0, 1) * spinGate;

  const ws = wf + wb + wl + wr + wsl + wsr;
  if (ws > 1) {
    const inv = 1 / ws;
    wf *= inv; wb *= inv; wl *= inv; wr *= inv; wsl *= inv; wsr *= inv;
  }
  const w0 = Math.max(0, 1 - (wf + wb + wl + wr + wsl + wsr));

  const steer = clip(wz / 0.85, -1, 1);
  const fastBoost = 1 + 0.06 * clip((Math.max(0, vx) - 0.125) / 0.055, 0, 1);
  const fwdAmpMod = [0, 1, 2, 3].map(i => fastBoost * (1 - 0.32 * steer * signs[i]));
  const revAmpMod = [0, 1, 2, 3].map(i => 1 + 0.35 * steer * signs[i]);

  const uFwd = wf > 0 ? evalPrimitive(phi, fwdPrim, fwdAmpMod) : null;
  const uBack = wb > 0 ? evalPrimitive(phi, prims.kbkF, revAmpMod) : null;
  const uSpinL = wl > 0 ? evalPrimitive(phi, prims.kvtL) : null;
  const uSpinR = wr > 0 ? evalPrimitive(phi, prims.kvtR) : null;
  const uSideL = wsl > 0 ? evalPrimitive(phi, prims.ksideL) : null;
  const uSideR = wsr > 0 ? evalPrimitive(phi, prims.ksideR) : null;

  const uBase = new Float64Array(4);
  for (let i = 0; i < 4; i++) {
    uBase[i] = w0 * support[i]
      + (uFwd ? wf * uFwd[i] : 0)
      + (uBack ? wb * uBack[i] : 0)
      + (uSpinL ? wl * uSpinL[i] : 0)
      + (uSpinR ? wr * uSpinR[i] : 0)
      + (uSideL ? wsl * uSideL[i] : 0)
      + (uSideR ? wsr * uSideR[i] : 0);
  }
  const fwdFreq = 2.05 + 1.10 * clip(Math.max(0, vx) / 0.125, 0, 1.25);
  const freq = (
    w0 * 2.50
    + wf * fwdFreq
    + wb * prims.kbkF.freq
    + wl * prims.kvtL.freq
    + wr * prims.kvtR.freq
    + wsl * prims.ksideL.freq
    + wsr * prims.ksideR.freq
  );
  const moving = Math.abs(vx) > 0.008 || Math.abs(vy) > 0.006 || Math.abs(wz) > 0.04;
  return {uBase, freq, moving};
}

export class QuaddlePmtgController {
  constructor(config, bodyId, qids, vids, policyFn = null) {
    this.config = config;
    this.bodyId = bodyId;
    this.qids = qids.map(Number);
    this.vids = vids.map(Number);
    this.policy = typeof policyFn === 'function' ? policyFn : null;
    this.controlHz = Number(config.controlHz ?? 50);
    this.dt = 1 / this.controlHz;
    this.residualScale = Number(config.residualScale ?? 0.42);
    this.emaAlpha = Number(config.emaAlpha ?? 0.62);
    this.maxSlew = Number(config.maxSlewRadS ?? 9.2);
    this.signs = config.actuatorSigns.map(Number);
    this.supportU = config.supportU.map(Number);
    this.residualEnabled = true;
    this._obsBuf = new Float32Array(36);
    this.reset();
  }

  get hasPolicy() {
    return typeof this.policy === 'function';
  }

  get residualActive() {
    return Boolean(this.hasPolicy && this.residualEnabled);
  }

  setPolicy(policyFn) {
    this.policy = typeof policyFn === 'function' ? policyFn : null;
  }

  setResidualEnabled(enabled) {
    this.residualEnabled = Boolean(enabled);
    if (!this.residualEnabled) {
      this.prevAction.fill(0);
      this.prev2Action.fill(0);
    }
  }

  reset(initialCtrl = null) {
    this.cmd = [0, 0, 0];
    this.phase = 0;
    this.lastTime = -1;
    this.tick = -1;
    this.prevAction = new Float64Array(4);
    this.prev2Action = new Float64Array(4);
    this.uFilt = Float64Array.from(this.supportU);
    this.currentCtrl = new Float64Array(4);
    if (initialCtrl) {
      for (let i = 0; i < 4; i++) {
        const c = clip(Number(initialCtrl[i] ?? 0), -1.2, 1.2);
        this.currentCtrl[i] = c;
        this.uFilt[i] = c * this.signs[i];
      }
    } else {
      for (let i = 0; i < 4; i++) {
        this.currentCtrl[i] = clip(this.supportU[i] * this.signs[i], -1.2, 1.2);
      }
    }
  }

  syncFromCtrl(ctrl, now = 0) {
    for (let i = 0; i < 4; i++) {
      const c = clip(Number(ctrl[i] ?? 0), -1.2, 1.2);
      this.currentCtrl[i] = c;
      this.uFilt[i] = c * this.signs[i];
    }
    this.prevAction.fill(0);
    this.prev2Action.fill(0);
    this.lastTime = now;
    this.tick = Math.floor(now * this.controlHz + 1e-8);
  }

  setCommand(value) {
    if (!Array.isArray(value) || value.length !== 3 || !value.every(Number.isFinite)) {
      throw new Error('Invalid Quaddle PMTG velocity command');
    }
    this.cmd = [
      clip(value[0], -0.16, 0.19),
      clip(value[1], -0.055, 0.055),
      clip(value[2], -1.35, 1.35),
    ];
  }

  buildObservation(data, uBase, moving) {
    const obs = this._obsBuf;
    const r = this.bodyId * 9;
    const m = data.xmat;
    // [0..2]: projected gravity = R^T @ [0, 0, -1]
    obs[0] = -m[r + 6];
    obs[1] = -m[r + 7];
    obs[2] = -m[r + 8];
    // [3..5]: local linear velocity [v_left, v_fwd, v_up] / 0.20
    const vxW = data.qvel[0], vyW = data.qvel[1], vzW = data.qvel[2];
    const vBx = m[r] * vxW + m[r + 3] * vyW + m[r + 6] * vzW;
    const vBy = m[r + 1] * vxW + m[r + 4] * vyW + m[r + 7] * vzW;
    const vBz = m[r + 2] * vxW + m[r + 5] * vyW + m[r + 8] * vzW;
    obs[3] = vBx / 0.20;
    obs[4] = -vBy / 0.20;
    obs[5] = vBz / 0.20;
    // [6..8]: local angular velocity qvel[3..5] / 5.0
    obs[6] = data.qvel[3] / 5.0;
    obs[7] = data.qvel[4] / 5.0;
    obs[8] = data.qvel[5] / 5.0;
    // [9..16]: logical thigh q_rel and dq / 10.0
    for (let i = 0; i < 4; i++) {
      obs[9 + i] = data.qpos[this.qids[i]] * this.signs[i] - this.supportU[i];
      obs[13 + i] = (data.qvel[this.vids[i]] * this.signs[i]) / 10.0;
    }
    // [17..28]: prev_action, prev2_action, uBase - supportU
    for (let i = 0; i < 4; i++) {
      obs[17 + i] = this.prevAction[i];
      obs[21 + i] = this.prev2Action[i];
      obs[25 + i] = uBase[i] - this.supportU[i];
    }
    // [29..31]: normalized continuous velocity command
    obs[29] = this.cmd[0] / 0.15;
    obs[30] = this.cmd[1] / 0.06;
    obs[31] = this.cmd[2] / 1.20;
    // [32..35]: 2-harmonic phase clock (0 when standing)
    obs[32] = moving ? Math.sin(this.phase) : 0;
    obs[33] = moving ? Math.cos(this.phase) : 0;
    obs[34] = moving ? Math.sin(2 * this.phase) : 0;
    obs[35] = moving ? Math.cos(2 * this.phase) : 0;
    return Float32Array.from(obs);
  }

  async updateAsync(model, data, mj) {
    const now = Number(data.time);
    if (now < this.lastTime) this.reset(data.ctrl);
    const tick = Math.floor(now * this.controlHz + 1e-8);
    if (tick !== this.tick) {
      this.tick = tick;
      const {uBase, freq, moving} = continuousBase(this.cmd, this.phase, this.config);
      let act = [0, 0, 0, 0];
      if (this.residualActive) {
        mj.mj_forward(model, data);
        const obs = this.buildObservation(data, uBase, moving);
        const raw = await this.policy(obs);
        if (!raw || raw.length !== 4 || !Array.from(raw).every(Number.isFinite)) {
          throw new Error('PMTG PPO policy returned invalid action');
        }
        act = [0, 1, 2, 3].map(i => clip(Number(raw[i]), -1, 1));
      }
      const maxDelta = this.maxSlew * this.dt;
      for (let i = 0; i < 4; i++) {
        const rawU = uBase[i] + this.residualScale * act[i];
        const emaU = (1 - this.emaAlpha) * this.uFilt[i] + this.emaAlpha * rawU;
        const nextU = this.uFilt[i] + clip(emaU - this.uFilt[i], -maxDelta, maxDelta);
        const phys = clip(nextU * this.signs[i], -1.2, 1.2);
        this.uFilt[i] = phys * this.signs[i];
        this.currentCtrl[i] = phys;
        this.prev2Action[i] = this.prevAction[i];
        this.prevAction[i] = act[i];
        data.ctrl[i] = phys;
      }
      this.phase = moving ? (this.phase + TWO_PI * freq * this.dt) % TWO_PI : 0;
      this.lastTime = now;
    } else {
      for (let i = 0; i < 4; i++) data.ctrl[i] = this.currentCtrl[i];
    }
  }
}
