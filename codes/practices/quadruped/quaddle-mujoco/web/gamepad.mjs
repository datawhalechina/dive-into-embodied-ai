// JavaScript port of gamepad_mapper.py for Petoi Quaddle Q34B/Q37/BM769 controllers.
// Pure logic with zero DOM dependencies so it runs in both browser UI and Node tests.

export const EYE_COLORS = ['vcb', 'vco', 'vcp', 'vcg', 'vcr', 'vcy', 'vcv'];
export const EYE_COLOR_HEX = {
  vcb: '#3b82f6',
  vco: '#f97316',
  vcp: '#ec4899',
  vcg: '#22c55e',
  vcr: '#ef4444',
  vcy: '#eab308',
  vcv: '#a855f7',
};
export const EYE_MOODS = ['veP', 'veH', 'veS', 'ves'];

export const PHASE1_MOTION_TOKENS = new Set([
  'kup', 'calib', 'krest', 'khi', 'kpd', 'body_pose',
  'kwkF', 'kbkF', 'kwkL', 'kwkR', 'kbkL', 'kbkR', 'kvtL', 'kvtR',
  'kcrF', 'kcrL', 'kcrR', 'ktrF', 'ktrL', 'ktrR', 'ksideL', 'ksideR',
]);

export const PHASE2_MOTION_TOKENS = new Set([
  'khds', 'krc', 'kqStep', 'kqStepHalf', 'kbdF', 'kslide', 'kdragWkF',
  'kff', 'kbf', 'kflipRoll', 'kjumpSlide', 'ktiptoeF', 'kmarchF',
  'kvt2L', 'kvt2R', 'kpaceF', 'kqBiped', 'kqFrontScoot', 'kbackScoot',
  'kglide', 'ktriCatF', 'ktriCatL', 'ktriCatR', 'kqDance',
]);

export const ALL_SUPPORTED_MOTION_TOKENS = new Set([
  ...PHASE1_MOTION_TOKENS,
  ...PHASE2_MOTION_TOKENS,
]);

export function emptyGamepadInput() {
  return {
    lx: 0, ly: 0, rx: 0, ry: 0,
    dpadX: 0, dpadY: 0,
    a: false, b: false, x: false, y: false,
    lb: false, lt: false, rb: false, rt: false,
    copy: false, program: false, oBtn: false, tBtn: false, pair: false,
  };
}

export function remapRawQ37FaceButtons(a, b, x, y) {
  return {a: Boolean(b), b: Boolean(a), x: Boolean(y), y: Boolean(x)};
}

/**
 * Translate a standard Web Gamepad API snapshot into physical-label GamepadInput.
 * Standard mapping:
 *   buttons[0]=A/bottom, [1]=B/right, [2]=X/left, [3]=Y/top,
 *   [4]=LB, [5]=RB, [6]=LT, [7]=RT, [8]=Select/Copy, [9]=Start/Program,
 *   [10]=L3/O, [11]=R3/T, [12]=D-Up, [13]=D-Down, [14]=D-Left, [15]=D-Right, [16]=Home/Pair
 *   axes[0]=LX (+right), [1]=LY (+down -> inverted to +up), [2]=RX (+right), [3]=RY (+down -> inverted to +up)
 */
export function readBrowserGamepad(gp, model = 'Q34B') {
  const btn = index => Boolean(gp?.buttons?.[index]?.pressed || (gp?.buttons?.[index]?.value ?? 0) > 0.5);
  const axis = index => {
    const v = Number(gp?.axes?.[index] ?? 0);
    return Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0;
  };
  let face = {a: btn(0), b: btn(1), x: btn(2), y: btn(3)};
  if (model === 'Q37') face = remapRawQ37FaceButtons(face.a, face.b, face.x, face.y);
  const dpadX = (btn(15) ? 1 : 0) - (btn(14) ? 1 : 0);
  const dpadY = (btn(12) ? 1 : 0) - (btn(13) ? 1 : 0);
  return {
    lx: axis(0),
    ly: -axis(1),
    rx: axis(2),
    ry: -axis(3),
    dpadX,
    dpadY,
    ...face,
    lb: btn(4),
    rb: btn(5),
    lt: btn(6),
    rt: btn(7),
    copy: btn(8),
    program: btn(9),
    oBtn: btn(10),
    tBtn: btn(11),
    pair: btn(16),
  };
}

const COMBO_TABLE = {
  'y:U:1': 'ktrF', 'y:L:1': 'ktrL', 'y:R:1': 'ktrR', 'y:D:1': 'kbdF',
  'y:U:0': 'ktrF', 'y:L:0': 'ktrL', 'y:R:0': 'ktrR', 'y:D:0': 'kslide',
  'x:U:1': 'kcrF', 'x:L:1': 'kcrL', 'x:R:1': 'kcrR', 'x:D:1': 'kdragWkF',
  'x:U:0': 'kcrF', 'x:L:0': 'kcrL', 'x:R:0': 'kcrR', 'x:D:0': 'kdragWkF',
  'b:U:1': 'kff', 'b:L:1': 'kflipRoll', 'b:R:1': 'kjumpSlide', 'b:D:1': 'kbf',
  'b:U:0': 'kff', 'b:L:0': 'kflipRoll', 'b:R:0': 'kjumpSlide', 'b:D:0': 'kbf',
  'a:U:1': 'ktiptoeF', 'a:L:1': 'ksideL', 'a:R:1': 'ksideR', 'a:D:1': 'kmarchF',
  'a:U:0': 'ktiptoeF', 'a:L:0': 'kvt2L', 'a:R:0': 'kvt2R', 'a:D:0': 'kpaceF',
  'rb:U:0': 'kqBiped', 'rb:L:0': 'kqFrontScoot', 'rb:R:0': 'kglide', 'rb:D:0': 'kbackScoot',
  'rt:U:0': 'ktriCatF', 'rt:L:0': 'ktriCatL', 'rt:R:0': 'ktriCatR', 'rt:D:0': 'kqDance',
};

const WALK8 = {
  U: 'kwkF',
  D: 'kbkF',
  L: 'kvtL',
  R: 'kvtR',
  UL: 'kwkL',
  UR: 'kwkR',
  DL: 'kbkL',
  DR: 'kbkR',
};

export class PetoiGamepadMapper {
  static MAX_MACRO_STEPS = 48;
  static STICK_ENTRY = 0.50;
  static STICK_EXIT = 0.30;
  static LONG_PRESS_S = 0.60;
  static MACRO_HOLD_S = 1.00;

  constructor(model = 'Q34B') {
    if (!['Q34B', 'Q37', 'BM769'].includes(model)) {
      throw new Error(`Unsupported gamepad model: ${model}`);
    }
    this.model = model;
    this.connected = true;
    this.gyroEnabled = true;
    this.screen = {
      colorIndex: 0,
      moodIndex: 3,
      listening: false,
      talking: false,
    };
    this.activeToken = 'kup';
    this.activeBodyPose = [0, 0];
    this.lastComboToken = null;
    this.tempSkillToken = null;
    this.scoutModules = {light: false, second_serial: false, ir_distance: false, gesture: false};

    this._prev = emptyGamepadInput();
    this._pressTime = {};
    this._modifierUsed = {};
    this._ltUsedWithRstick = false;
    this._lstickDir = null;
    this._rstickDir = null;
    this._comboLatched = null;
    this._bodyPoseActive = false;

    this.macroRecording = false;
    this.macroPlaying = false;
    this.macroSteps = [];
    this._macroLastRecordT = 0;
    this._macroPlayIndex = 0;
    this._macroNextPlayT = 0;
    this._programHoldTriggered = false;
  }

  get screenSnapshot() {
    return {
      colorToken: EYE_COLORS[this.screen.colorIndex],
      moodToken: EYE_MOODS[this.screen.moodIndex],
      listening: this.screen.listening,
      talking: this.screen.talking,
    };
  }

  disconnect(now) {
    this.connected = false;
    this.macroRecording = false;
    this.macroPlaying = false;
    this.macroSteps = [];
    this._lstickDir = null;
    this._rstickDir = null;
    this._comboLatched = null;
    this._bodyPoseActive = false;
    this.activeToken = 'kup';
    this.activeBodyPose = [0, 0];
    this._prev = emptyGamepadInput();
    return [{timeS: now, token: 'kup', source: 'disconnect', bodyPose: [0, 0], supported: true}];
  }

  reconnect() {
    this.connected = true;
    this._prev = emptyGamepadInput();
  }

  static classify8Dir(x, y, prevDir) {
    const mag = Math.hypot(x, y);
    const thresh = prevDir !== null ? PetoiGamepadMapper.STICK_EXIT : PetoiGamepadMapper.STICK_ENTRY;
    if (mag < thresh) return null;
    const angle = (Math.atan2(y, x) * 180) / Math.PI;
    if (angle >= -22.5 && angle < 22.5) return 'R';
    if (angle >= 22.5 && angle < 67.5) return 'UR';
    if (angle >= 67.5 && angle < 112.5) return 'U';
    if (angle >= 112.5 && angle < 157.5) return 'UL';
    if (angle >= 157.5 || angle < -157.5) return 'L';
    if (angle >= -157.5 && angle < -112.5) return 'DL';
    if (angle >= -112.5 && angle < -67.5) return 'D';
    return 'DR';
  }

  static classify4Dir(x, y, prevDir) {
    const ax = Math.abs(x);
    const ay = Math.abs(y);
    const dom = Math.max(ax, ay);
    const thresh = prevDir !== null ? PetoiGamepadMapper.STICK_EXIT : PetoiGamepadMapper.STICK_ENTRY;
    if (dom < thresh) return null;
    if (ay >= ax) return y > 0 ? 'U' : 'D';
    return x > 0 ? 'R' : 'L';
  }

  static dpad4Dir(dx, dy) {
    if (dy > 0) return 'U';
    if (dy < 0) return 'D';
    if (dx < 0) return 'L';
    if (dx > 0) return 'R';
    return null;
  }

  _emitMotion(now, token, source, events, bodyPose = [0, 0], isCombo = false, recordable = true) {
    if (this.macroPlaying && source !== 'macro') this.macroPlaying = false;
    this.activeToken = token;
    this.activeBodyPose = bodyPose;
    if (isCombo) this.lastComboToken = token;
    const supported = ALL_SUPPORTED_MOTION_TOKENS.has(token);
    events.push({timeS: now, token, source, bodyPose, supported});
    if (recordable && this.macroRecording && this.macroSteps.length < PetoiGamepadMapper.MAX_MACRO_STEPS) {
      const delayS = this.macroSteps.length ? Math.max(0, now - this._macroLastRecordT) : 0;
      this.macroSteps.push({delayS, token, bodyPose});
      this._macroLastRecordT = now;
    }
  }

  _handleLtRstick(now, rdir, events) {
    const prev = this._rstickDir;
    if (rdir === prev) return;
    if (prev === 'L' && this.screen.listening) {
      this.screen.listening = false;
      events.push({timeS: now, token: 'vel', source: 'screen', bodyPose: [0, 0], supported: true});
    }
    if (prev === 'R' && this.screen.talking) {
      this.screen.talking = false;
      events.push({timeS: now, token: 'vet', source: 'screen', bodyPose: [0, 0], supported: true});
    }
    this._rstickDir = rdir;
    if (rdir === null) return;
    this._ltUsedWithRstick = true;
    if (rdir === 'U') {
      this.screen.colorIndex = (this.screen.colorIndex + 1) % EYE_COLORS.length;
      events.push({timeS: now, token: EYE_COLORS[this.screen.colorIndex], source: 'screen', bodyPose: [0, 0], supported: true});
    } else if (rdir === 'D') {
      this.screen.moodIndex = (this.screen.moodIndex + 1) % EYE_MOODS.length;
      events.push({timeS: now, token: EYE_MOODS[this.screen.moodIndex], source: 'screen', bodyPose: [0, 0], supported: true});
    } else if (rdir === 'L') {
      this.screen.listening = true;
      events.push({timeS: now, token: 'veL', source: 'screen', bodyPose: [0, 0], supported: true});
    } else if (rdir === 'R') {
      this.screen.talking = true;
      events.push({timeS: now, token: 'veT', source: 'screen', bodyPose: [0, 0], supported: true});
    }
  }

  update(rawInp, now) {
    const inp = {...emptyGamepadInput(), ...rawInp};
    const events = [];
    if (!this.connected) return events;

    if (inp.pair && !this._prev.pair) return this.disconnect(now);

    for (const name of ['a', 'b', 'x', 'y', 'lb', 'lt', 'rb', 'rt', 'program']) {
      if (inp[name] && !this._prev[name]) {
        this._pressTime[name] = now;
        this._modifierUsed[name] = false;
        if (name === 'lt') this._ltUsedWithRstick = false;
        if (name === 'program') this._programHoldTriggered = false;
      }
    }

    if (inp.rt && !this._prev.rt) {
      this.gyroEnabled = !this.gyroEnabled;
      events.push({timeS: now, token: 'gyro_toggle', source: 'system', bodyPose: [0, 0], supported: true});
    }
    if (inp.oBtn && !this._prev.oBtn) {
      this.gyroEnabled = !this.gyroEnabled;
      events.push({timeS: now, token: 'gyro_toggle', source: 'system', bodyPose: [0, 0], supported: true});
    }

    if (inp.program && !this._programHoldTriggered) {
      if (now - (this._pressTime.program ?? now) >= PetoiGamepadMapper.MACRO_HOLD_S) {
        this._programHoldTriggered = true;
        this.macroPlaying = false;
        this.macroRecording = true;
        this.macroSteps = [];
        this._macroLastRecordT = now;
        events.push({timeS: now, token: '[MACRO] recording', source: 'macro_state', bodyPose: [0, 0], supported: true});
      }
    }
    if (!inp.program && this._prev.program && !this._programHoldTriggered) {
      if (this.macroRecording) {
        this.macroRecording = false;
        events.push({timeS: now, token: `[MACRO] saved ${this.macroSteps.length}`, source: 'macro_state', bodyPose: [0, 0], supported: true});
      } else if (this.macroPlaying) {
        this.macroPlaying = false;
        events.push({timeS: now, token: '[MACRO] stopped', source: 'macro_state', bodyPose: [0, 0], supported: true});
      } else if (this.macroSteps.length) {
        this.macroPlaying = true;
        this._macroPlayIndex = 0;
        this._macroNextPlayT = now;
      }
    }

    if (this.macroPlaying && this._macroPlayIndex < this.macroSteps.length) {
      const step = this.macroSteps[this._macroPlayIndex];
      if (now >= this._macroNextPlayT) {
        this._emitMotion(now, step.token, 'macro', events, step.bodyPose, false, false);
        this._macroPlayIndex += 1;
        if (this._macroPlayIndex < this.macroSteps.length) {
          this._macroNextPlayT = now + this.macroSteps[this._macroPlayIndex].delayS;
        } else {
          this.macroPlaying = false;
        }
      }
    }

    if (inp.copy && !this._prev.copy && this.lastComboToken) {
      this._emitMotion(now, this.lastComboToken, 'copy', events);
    }
    if (inp.tBtn && !this._prev.tBtn && this.tempSkillToken) {
      this._emitMotion(now, this.tempSkillToken, 'temp_skill', events);
    }

    const rdir = PetoiGamepadMapper.classify4Dir(inp.rx, inp.ry, inp.lt ? this._rstickDir : null);
    if (inp.lt) {
      this._handleLtRstick(now, rdir, events);
    } else {
      if (this._rstickDir !== null) this._handleLtRstick(now, null, events);
      const rmag = Math.hypot(inp.rx, inp.ry);
      if (rmag >= 0.15) {
        this._bodyPoseActive = true;
        const pose = [Math.max(-1, Math.min(1, inp.rx)), Math.max(-1, Math.min(1, inp.ry))];
        if (
          this.activeToken !== 'body_pose' ||
          Math.hypot(pose[0] - this.activeBodyPose[0], pose[1] - this.activeBodyPose[1]) > 0.03
        ) {
          this._emitMotion(now, 'body_pose', 'rstick', events, pose);
        }
      } else if (this._bodyPoseActive) {
        this._bodyPoseActive = false;
        this._emitMotion(now, 'kup', 'rstick_center', events);
      }
    }

    let activeMod = null;
    for (const mod of ['y', 'x', 'b', 'a', 'rb', 'rt']) {
      if (inp[mod]) {
        activeMod = mod;
        break;
      }
    }

    const padDir = PetoiGamepadMapper.dpad4Dir(inp.dpadX, inp.dpadY);
    const prevPadDir = PetoiGamepadMapper.dpad4Dir(this._prev.dpadX, this._prev.dpadY);
    if (padDir !== null && padDir !== prevPadDir) {
      if (activeMod && ['a', 'b', 'x', 'y'].includes(activeMod)) {
        const tok = COMBO_TABLE[`${activeMod}:${padDir}:1`];
        if (tok) {
          this._modifierUsed[activeMod] = true;
          this._emitMotion(now, tok, `combo_${activeMod}_pad`, events, [0, 0], true);
        }
      } else {
        const scoutMap = {U: 'light', D: 'second_serial', L: 'ir_distance', R: 'gesture'};
        const modName = scoutMap[padDir];
        this.scoutModules[modName] = !this.scoutModules[modName];
        events.push({timeS: now, token: `module:${modName}`, source: 'scout_pad', bodyPose: [0, 0], supported: true});
      }
    }

    const l4 = PetoiGamepadMapper.classify4Dir(inp.lx, inp.ly, activeMod ? this._lstickDir : null);
    const l8 = PetoiGamepadMapper.classify8Dir(inp.lx, inp.ly, this._lstickDir);
    if (activeMod !== null && l4 !== null) {
      const tok = COMBO_TABLE[`${activeMod}:${l4}:0`];
      if (tok) {
        this._modifierUsed[activeMod] = true;
        if (tok !== this._comboLatched) {
          this._comboLatched = tok;
          this._emitMotion(now, tok, `combo_${activeMod}_stick`, events, [0, 0], true);
        }
        this._lstickDir = l4;
      }
    } else if (activeMod === null) {
      this._comboLatched = null;
      if (l8 !== this._lstickDir) {
        this._lstickDir = l8;
        if (l8 === null) {
          this._emitMotion(now, 'kup', 'lstick_center', events);
        } else {
          this._emitMotion(now, WALK8[l8], 'lstick_8dir', events);
        }
      }
    } else if (l4 === null && this._comboLatched !== null) {
      this._comboLatched = null;
      this._lstickDir = null;
      this._emitMotion(now, 'kup', 'combo_release', events);
    }

    const released = btn => !inp[btn] && this._prev[btn];
    if (released('x') && !this._modifierUsed.x) this._emitMotion(now, 'krest', 'click_x', events);
    if (released('y') && !this._modifierUsed.y) this._emitMotion(now, 'khi', 'click_y', events);
    if (released('a') && !this._modifierUsed.a) this._emitMotion(now, 'khds', 'click_a', events);
    if (released('b') && !this._modifierUsed.b) this._emitMotion(now, 'calib', 'click_b', events);
    if (released('lb')) {
      const held = now - (this._pressTime.lb ?? now);
      this._emitMotion(now, held >= PetoiGamepadMapper.LONG_PRESS_S ? 'kpd' : 'krc', held >= PetoiGamepadMapper.LONG_PRESS_S ? 'long_lb' : 'click_lb', events);
    }
    if (released('lt') && !this._ltUsedWithRstick) {
      const held = now - (this._pressTime.lt ?? now);
      this._emitMotion(now, held >= PetoiGamepadMapper.LONG_PRESS_S ? 'kqStep' : 'kqStepHalf', held >= PetoiGamepadMapper.LONG_PRESS_S ? 'long_lt' : 'click_lt', events);
    }

    this._prev = inp;
    return events;
  }
}
