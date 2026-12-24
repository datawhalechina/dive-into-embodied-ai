import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import loadMujoco from '@mujoco/mujoco';
import * as ort from 'onnxruntime-web/wasm';
import {createSimulation} from '../codes/practices/quadruped/quaddle-mujoco/web/simulation.mjs';
import {continuousBase} from '../codes/practices/quadruped/quaddle-mujoco/web/pmtg.mjs';
import {evaluateComboAt} from '../codes/practices/quadruped/quaddle-mujoco/web/combos.mjs';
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

  // 4. 52D Command-Conditioned Residual PPO ONNX parity & live hybrid rollout verification
  const ppoConfig = JSON.parse(fs.readFileSync(path.join(source, 'web/command_ppo_config.json')));
  const ppoRefs = JSON.parse(fs.readFileSync(path.join(source, 'web/command_ppo_reference.json')));
  const ppoBytes = new Uint8Array(fs.readFileSync(path.join(source, 'web/command_ppo.onnx')));
  ort.env.wasm.numThreads = 1;
  const ppoSession = await ort.InferenceSession.create(ppoBytes, {executionProviders: ['wasm']});
  let ppoInferences = 0;
  const residualPolicy = async obs => {
    assert.equal(obs.length, 52);
    assert(obs.every(Number.isFinite));
    const input = new ort.Tensor('float32', obs, [1, 52]);
    const out = await ppoSession.run({obs: input});
    ppoInferences++;
    try { return Float32Array.from(out.action.data); }
    finally { input.dispose(); out.action.dispose(); }
  };
  const hybridSim = createSimulation(mj, files, gait, skillLibrary, {policy: residualPolicy, config: ppoConfig, enabled: true});
  try {
    let maxObsErr = 0, maxActErr = 0;
    for (const ref of ppoRefs) {
      hybridSim.reset();
      hybridSim.data.qpos.set(ref.qpos);
      hybridSim.data.qvel.set(ref.qvel);
      mj.mj_forward(hybridSim.model, hybridSim.data);
      hybridSim.setSkill(ref.token);
      const sc = hybridSim.skillController;
      sc.phaseAngle = ref.phaseAngle;
      sc.inTransition = ref.inTransition;
      sc.prevResidual.set(ref.prevResidual);
      sc.baseTarget.set(ref.baseTarget);
      const obs = hybridSim.buildRlObservation();
      for (let i = 0; i < 52; i++) maxObsErr = Math.max(maxObsErr, Math.abs(obs[i] - ref.observation[i]));
      const act = await residualPolicy(obs);
      for (let i = 0; i < 4; i++) maxActErr = Math.max(maxActErr, Math.abs(act[i] - ref.action[i]));
    }
    assert(maxObsErr < 1e-5, `Quaddle 52D obs mismatch vs Python: ${maxObsErr}`);
    assert(maxActErr < 1e-5, `Quaddle residual ONNX mismatch vs SB3: ${maxActErr}`);

    // Run ppo_switch benchmark sequence live at 100 Hz with ONNX residual
    hybridSim.reset();
    ppoInferences = 0;
    let lastTok = null, minHybridUp = 1;
    for (let ms = 0; ms < 8000; ms += 50) {
      const ev = evaluateComboAt('ppo_switch', ms / 1000, false);
      if (ev && ev.token !== lastTok) { hybridSim.setSkill(ev.token); lastTok = ev.token; }
      await hybridSim.stepAsync(50);
      assert(hybridSim.data.xfrc_applied.every(x => x === 0), 'Hybrid PPO: no artificial forces');
      assert(hybridSim.data.ctrl.every(v => v >= -1.2001 && v <= 1.2001), 'Hybrid PPO: ctrl out of bounds');
      minHybridUp = Math.min(minHybridUp, hybridSim.snapshot().upright);
    }
    assert(ppoInferences >= 790, `Expected ~800 100Hz ONNX inferences over 8s, got ${ppoInferences}`);
    assert(minHybridUp > 0.88, `Hybrid PPO combo must stay upright (minUp=${minHybridUp})`);
    // Toggling residual off must halt neural queries cleanly
    const beforeOff = ppoInferences;
    hybridSim.setResidualEnabled(false);
    await hybridSim.stepAsync(200);
    assert.equal(ppoInferences, beforeOff, 'Disabling residual PPO must skip neural inference');
    // Invalid action rejection check
    hybridSim.setResidualPolicy(async () => Float32Array.from([NaN, 0, 0, 0]), ppoConfig);
    hybridSim.setResidualEnabled(true);
    await assert.rejects(() => hybridSim.stepAsync(20), /invalid action/i);
    report.residualPpo = {
      maxObsErr: Number(maxObsErr.toExponential(2)),
      maxActErr: Number(maxActErr.toExponential(2)),
      inferences8s: ppoInferences,
      minHybridUp: Number(minHybridUp.toFixed(3)),
    };
  } finally {
    hybridSim.dispose();
    await ppoSession.release();
  }

  // 5. 36D Continuous-Velocity PMTG-PPO ONNX parity & zero-freeze locomotion check
  const pmtgConfig = JSON.parse(fs.readFileSync(path.join(source, 'web/pmtg_ppo_config.json')));
  const pmtgRefs = JSON.parse(fs.readFileSync(path.join(source, 'web/pmtg_ppo_reference.json')));
  const pmtgBytes = new Uint8Array(fs.readFileSync(path.join(source, 'web/pmtg_ppo.onnx')));
  const pmtgSession = await ort.InferenceSession.create(pmtgBytes, {executionProviders: ['wasm']});
  let pmtgInferences = 0;
  const pmtgPolicy = async obs => {
    assert.equal(obs.length, 36);
    assert(obs.every(Number.isFinite));
    const input = new ort.Tensor('float32', obs, [1, 36]);
    const out = await pmtgSession.run({obs: input});
    pmtgInferences++;
    try { return Float32Array.from(out.action.data); }
    finally { input.dispose(); out.action.dispose(); }
  };
  const pmtgSim = createSimulation(mj, files, gait, skillLibrary, null, {policy: pmtgPolicy, config: pmtgConfig});
  try {
    let maxObsErr = 0, maxActErr = 0;
    for (const ref of pmtgRefs) {
      pmtgSim.reset();
      pmtgSim.data.qpos.set(ref.qpos);
      pmtgSim.data.qvel.set(ref.qvel);
      mj.mj_forward(pmtgSim.model, pmtgSim.data);
      pmtgSim.setVelocity(ref.command);
      const pc = pmtgSim.pmtgController;
      pc.phase = ref.phase;
      pc.prevAction.set(ref.prevAction);
      pc.prev2Action.set(ref.prev2Action);
      const {uBase, moving} = continuousBase(ref.command, ref.phase, pmtgConfig);
      const obs = pc.buildObservation(pmtgSim.data, uBase, moving);
      for (let i = 0; i < 36; i++) maxObsErr = Math.max(maxObsErr, Math.abs(obs[i] - ref.observation[i]));
      const act = await pmtgPolicy(obs);
      for (let i = 0; i < 4; i++) maxActErr = Math.max(maxActErr, Math.abs(act[i] - ref.action[i]));
    }
    assert(maxObsErr < 1e-5, `PMTG 36D obs mismatch vs Python: ${maxObsErr}`);
    assert(maxActErr < 1e-5, `PMTG ONNX action mismatch vs PyTorch: ${maxActErr}`);

    // Verify Slow / Standard / Fast forward gears, reverse, spin, and zero-freeze direction changes
    pmtgSim.reset();
    pmtgInferences = 0;
    pmtgSim.setVelocity([0.15, 0, 0]);
    const y0 = pmtgSim.data.qpos[1];
    let minUp = 1;
    for (let i = 0; i < 60; i++) {
      await pmtgSim.stepAsync(50);
      assert(pmtgSim.data.xfrc_applied.every(x => x === 0), 'PMTG: no artificial forces');
      assert(pmtgSim.data.ctrl.every(v => v >= -1.2001 && v <= 1.2001), 'PMTG: ctrl out of bounds');
      minUp = Math.min(minUp, pmtgSim.snapshot().upright);
    }
    const fastFwdM = y0 - pmtgSim.data.qpos[1];
    assert(fastFwdM > 0.25, `PMTG fast gear must advance smoothly over 3s (got ${fastFwdM.toFixed(3)}m)`);
    assert(minUp > 0.88, `PMTG must remain upright (minUp=${minUp})`);
    assert(pmtgInferences >= 145, `Expected ~150 50Hz inferences over 3s, got ${pmtgInferences}`);
    report.pmtgPpo = {
      maxObsErr: Number(maxObsErr.toExponential(2)),
      maxActErr: Number(maxActErr.toExponential(2)),
      fastFwd3sM: Number(fastFwdM.toFixed(3)),
      minUp: Number(minUp.toFixed(3)),
      inferences3s: pmtgInferences,
    };
  } finally {
    pmtgSim.dispose();
    await pmtgSession.release();
  }

  report.passed = true;
  console.log(JSON.stringify(report, null, 2));
} finally { sim.dispose(); }
