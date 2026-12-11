import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import loadMujoco from '@mujoco/mujoco';
import {createSimulation} from '../codes/practices/quadruped/quaddle-mujoco/web/simulation.mjs';
import {
  ALL_SUPPORTED_MOTION_TOKENS,
  PetoiGamepadMapper,
  remapRawQ37FaceButtons,
} from '../codes/practices/quadruped/quaddle-mujoco/web/gamepad.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'codes/practices/quadruped/quaddle-mujoco');
const files = [['scene.xml', new Uint8Array(fs.readFileSync(path.join(source, 'models/scene.xml')))]];
for (const file of fs.readdirSync(path.join(source, 'models/assets'))) files.push([`assets/${file}`, new Uint8Array(fs.readFileSync(path.join(source, 'models/assets', file)))]);
const mj = await loadMujoco();
const gait = JSON.parse(fs.readFileSync(path.join(source, 'gait.json')));
const sim = createSimulation(mj, files, gait);
const wheelJoints = ['left_front_wheel', 'right_front_wheel', 'right_back_wheel', 'left_back_wheel'].map(name => {
  const id = mj.mj_name2id(sim.model, 3, name);
  assert(id >= 0, `Missing wheel joint ${name}`);
  assert.equal(sim.model.jnt_limited[id], 1, `${name} must have joint limits`);
  return {name, qposAdr: sim.model.jnt_qposadr[id]};
});
let minWheelRad = Infinity, maxWheelRad = -Infinity;
const assertWheelBounds = phase => {
  for (const {name, qposAdr} of wheelJoints) {
    const angle = sim.data.qpos[qposAdr];
    minWheelRad = Math.min(minWheelRad, angle);
    maxWheelRad = Math.max(maxWheelRad, angle);
    assert(angle > -.55 && angle < 1.0, `${name} dislocated during ${phase}: ${(angle * 180 / Math.PI).toFixed(1)} deg`);
  }
};
const report = {engine: 'MuJoCo WASM 3.16.0', passed: false};
try {
  assert.equal(sim.model.nu, 4);
  assert.equal(sim.model.neq, 4);
  assert(sim.geometry.length > 30, 'Real visual meshes must be present');
  for (const mesh of sim.geometry) assert(Math.max(...mesh.faces) < mesh.vertices.length / 3, 'Local mesh indices must be valid');
  sim.step(2000);
  assertWheelBounds('stand');
  assert(sim.snapshot().upright > .95);
  sim.setMode('walk');
  let minUpright = 1;
  const initialY = sim.data.qpos[1];
  for (let i = 0; i < 600; i++) {
    sim.step(100);
    assertWheelBounds('walk');
    minUpright = Math.min(minUpright, sim.snapshot().upright);
    assert(sim.data.qpos[2] > .025, 'Robot must stay above ground');
    assert(sim.data.xfrc_applied.every(x => x === 0), 'No artificial base forces');
    assert(sim.data.qfrc_applied.every(x => x === 0), 'No artificial joint forces');
  }
  report.walkSeconds = 60;
  report.forwardMeters = initialY - sim.data.qpos[1];
  report.minUpright = minUpright;
  assert(report.forwardMeters > 3.5, 'Joint-driven gait must make real forward progress');
  assert(minUpright > .90, 'Gait must remain upright');
  sim.setMode('stand');
  for (let i = 0; i < 40; i++) { sim.step(100); assertWheelBounds('stop'); }
  report.stopSpeed = sim.snapshot().speed;
  assert(report.stopSpeed < .001, 'Stand must settle, not freeze a moving body');
  assert(sim.data.ctrl.every(x => x === 0));
  sim.reset();
  assert.equal(sim.data.time, 0);
  assert.equal(sim.mode, 'stand');
  assert.deepEqual(Array.from(sim.data.qpos.slice(0, 3)), [0, 0, .065]);
  // Exercise manual turning + stopping (the /simulation manual flow that flipped unbounded wheel brackets).
  sim.step(1000);
  sim.setMode('walk');
  let heading = 0;
  for (let i = 0; i < 600; i++) {
    heading += .7 * .01;
    gait.heading_target_rad = heading;
    sim.step(10);
    assertWheelBounds('turn');
  }
  sim.setMode('stand');
  for (let i = 0; i < 30; i++) { sim.step(100); assertWheelBounds('turn-stop'); }
  report.wheelAngleRangeDeg = [Number((minWheelRad * 180 / Math.PI).toFixed(1)), Number((maxWheelRad * 180 / Math.PI).toFixed(1))];

  // Phase 1 + Phase 2 controller skill library & gamepad mapper verification
  const skillLibrary = JSON.parse(fs.readFileSync(path.join(source, 'reference/skills_phase2.json')));
  const skillSim = createSimulation(mj, files, gait, skillLibrary);
  try {
    assert.equal(skillSim.availableSkills.length, 46, 'All 46 Phase-1+2 skills must load');
    for (const token of ALL_SUPPORTED_MOTION_TOKENS) {
      assert(skillSim.availableSkills.includes(token), `Missing skill token ${token} in skills_phase2.json`);
    }
    const assertNoCheating = label => {
      assert(skillSim.data.qpos.every(Number.isFinite), `${label}: non-finite qpos`);
      assert(skillSim.data.xfrc_applied.every(x => x === 0), `${label}: artificial base force`);
      assert(skillSim.data.qfrc_applied.every(x => x === 0), `${label}: artificial joint force`);
      assert(skillSim.data.ctrl.every(v => v >= -1.2001 && v <= 1.2001), `${label}: ctrl out of bounds`);
    };

    // 1. Directional & posture checks across Phase 1 + Phase 2 in real WASM
    const testedSkills = {};
    const runSkillCheck = (token, steps, bodyPose = [0, 0]) => {
      skillSim.reset();
      skillSim.step(800); // settle standing
      const startY = skillSim.data.qpos[1];
      const startX = skillSim.data.qpos[0];
      const r0 = mj.mj_name2id(skillSim.model, 1, 'body') * 9;
      const startYaw = Math.atan2(skillSim.data.xmat[r0 + 3], skillSim.data.xmat[r0]);
      let prevYaw = startYaw;
      let totalYawRad = 0;
      skillSim.setSkill(token, bodyPose);
      let minUp = 1, maxPitch = -90, minPitch = 90;
      for (let i = 0; i < steps; i += 50) {
        skillSim.step(50);
        assertNoCheating(token);
        const curYaw = Math.atan2(skillSim.data.xmat[r0 + 3], skillSim.data.xmat[r0]);
        totalYawRad += Math.atan2(Math.sin(curYaw - prevYaw), Math.cos(curYaw - prevYaw));
        prevYaw = curYaw;
        const snap = skillSim.snapshot();
        minUp = Math.min(minUp, snap.upright);
        maxPitch = Math.max(maxPitch, snap.pitchDeg);
        minPitch = Math.min(minPitch, snap.pitchDeg);
      }
      const snap = skillSim.snapshot();
      const dYaw = totalYawRad * 180 / Math.PI;
      testedSkills[token] = {
        fwdM: Number((startY - skillSim.data.qpos[1]).toFixed(3)),
        latM: Number((skillSim.data.qpos[0] - startX).toFixed(3)),
        dYawDeg: Number(dYaw.toFixed(1)),
        endUp: Number(snap.upright.toFixed(3)),
        minUp: Number(minUp.toFixed(3)),
        pitchRangeDeg: [Number(minPitch.toFixed(1)), Number(maxPitch.toFixed(1))],
      };
      return testedSkills[token];
    };

    assert(runSkillCheck('kwkF', 3000).fwdM > 0.12, 'kwkF must walk forward');
    assert(runSkillCheck('kbkF', 3000).fwdM < -0.12, 'kbkF must walk backward');
    assert(runSkillCheck('kvtL', 2500).dYawDeg > 35, 'kvtL must spin CCW left');
    assert(runSkillCheck('kvtR', 2500).dYawDeg < -35, 'kvtR must spin CW right');
    assert(runSkillCheck('kcrF', 3000).fwdM > 0.08, 'kcrF must crawl forward');
    assert(runSkillCheck('ktrF', 3000).fwdM > 0.14, 'ktrF must trot forward');
    assert(runSkillCheck('ksideL', 3000).latM > 0.03, 'ksideL must move left');
    assert(runSkillCheck('ksideR', 3000).latM < -0.03, 'ksideR must move right');
    assert(runSkillCheck('body_pose', 1500, [0, 1]).pitchRangeDeg[1] > 8, 'body_pose nose-up must pitch positively');
    assert(runSkillCheck('khi', 3200).endUp > 0.94, 'khi must wave and auto-return upright');
    assert(runSkillCheck('kpaceF', 3000).fwdM > 0.10, 'kpaceF must pace forward');
    assert(runSkillCheck('kbdF', 3000).fwdM > 0.15, 'kbdF must bound forward');
    assert(runSkillCheck('kqDance', 3000).endUp > 0.92, 'kqDance must stay upright');
    assert(runSkillCheck('khds', 2800).pitchRangeDeg[0] < -20, 'khds must tilt nose down into handstand');
    assert(runSkillCheck('kqBiped', 2800).pitchRangeDeg[1] > 20, 'kqBiped must rear onto hind legs');

    // 2. Closed-loop recovery (krc) from krest & kpd
    skillSim.reset();
    skillSim.step(500);
    skillSim.setSkill('krest');
    skillSim.step(1500);
    skillSim.setSkill('krc');
    skillSim.step(2000);
    assertNoCheating('krc_from_krest');
    assert(skillSim.snapshot().upright > 0.95 && skillSim.data.qpos[2] > 0.042, 'krc must recover from krest');

    // 3. Pure-logic PetoiGamepadMapper verification
    assert.deepEqual(remapRawQ37FaceButtons(true, false, true, false), {a: false, b: true, x: false, y: true});
    const mapper = new PetoiGamepadMapper('Q34B');
    assert.equal(mapper.update({ly: 0.9}, 0.1)[0].token, 'kwkF');
    assert.equal(mapper.update({ly: 0.0}, 0.2)[0].token, 'kup');
    // Hold-before-stick combo + Copy shortcut
    mapper.update({y: true}, 0.3);
    const comboEv = mapper.update({y: true, ly: 0.9}, 0.4);
    assert.equal(comboEv.find(e => e.token === 'ktrF')?.token, 'ktrF');
    mapper.update({}, 0.5);
    assert.equal(mapper.update({copy: true}, 0.6)[0].token, 'ktrF');
    mapper.update({}, 0.7);
    // LT + Right Stick OLED eye color suppresses LT step-climb on release
    mapper.update({lt: true}, 1.0);
    const oledEv = mapper.update({lt: true, ry: 0.9}, 1.1);
    assert.equal(oledEv[0].token, 'vco');
    mapper.update({lt: true}, 1.2);
    const ltRelEv = mapper.update({}, 1.3);
    assert.equal(ltRelEv.length, 0, 'LT release after OLED screen use must not trigger step-climb');
    // 48-step macro record & replay + disconnect safety
    mapper.update({program: true}, 2.0);
    mapper.update({program: true}, 3.1); // starts recording
    assert.equal(mapper.macroRecording, true);
    mapper.update({program: false}, 3.2);
    mapper.update({x: true}, 3.3);
    mapper.update({x: false}, 3.4); // records krest
    mapper.update({program: true}, 3.5);
    mapper.update({program: false}, 3.6); // stops recording
    assert.equal(mapper.macroRecording, false);
    assert.equal(mapper.macroSteps.length, 1);
    assert.equal(mapper.macroSteps[0].token, 'krest');
    const discEv = mapper.disconnect(4.0);
    assert.equal(discEv[0].token, 'kup');
    assert.equal(mapper.macroSteps.length, 0);

    report.skillsCount = skillSim.availableSkills.length;
    report.testedSkills = testedSkills;
    report.gamepadMapperPassed = true;
  } finally { skillSim.dispose(); }

  report.passed = true;
  console.log(JSON.stringify(report, null, 2));
} finally { sim.dispose(); }
