import loadMujoco from '../quaddle/mujoco.js';
import {createSimulation} from '../quaddle/simulation.mjs';
import {createGo2} from './go2.mjs';
import {createG1} from './g1.mjs';
import {createPupper} from './pupper.mjs';
import {createMicroDuck} from './microduck.mjs';
import {extractGeometry} from './geometry.mjs';
import {injectArenaXml} from './arenas.mjs';

let sim, model, data, mj, controller, session, body, entry;
let mode = 'showcase', paused = false, visible = true, rate = 1, previous = 0, debt = 0;
let command = [0, 0, 0];
let latchedSkill = null, latchedPose = [0, 0];
const pending = [];
let started = false;
const textDecoder = new TextDecoder();
const textEncoder = new TextEncoder();
const INTERACTIVE_QUADDLE_GAITS = new Set(['kwkF', 'kbkF', 'kwkL', 'kwkR', 'kbkL', 'kbkR', 'kvtL', 'kvtR', 'ksideL', 'ksideR']);
function tuneQuaddleSkills(library) {
  if (!library?.skills) return library;
  const skills = {...library.skills};
  for (const token of INTERACTIVE_QUADDLE_GAITS) {
    if (skills[token]?.ramp_seconds) {
      skills[token] = {...skills[token], ramp_seconds: Math.min(skills[token].ramp_seconds, .05)};
    }
  }
  return {...library, skills};
}
function quaddleSkillForCommand([x, y, z]) {
  const eps = 1e-3;
  if (y > eps) return 'ksideL';
  if (y < -eps) return 'ksideR';
  if (x > eps) return z > eps ? 'kwkL' : z < -eps ? 'kwkR' : 'kwkF';
  if (x < -eps) return z > eps ? 'kbkL' : z < -eps ? 'kbkR' : 'kbkF';
  if (z > eps) return 'kvtL';
  if (z < -eps) return 'kvtR';
  return 'kup';
}
const get = async (name, json = false) => {
  const response = await fetch(new URL(name, import.meta.url));
  if (!response.ok) throw new Error(`Asset ${name}: HTTP ${response.status}`);
  return json ? response.json() : new Uint8Array(await response.arrayBuffer());
};
function fail(error) {
  paused = true;
  postMessage({type: 'error', detail: error instanceof Error ? error.message : String(error)});
}
function sendState() {
  const position = data.xpos.slice(body * 3, body * 3 + 3);
  const positions = data.geom_xpos.slice(), rotations = data.geom_xmat.slice();
  postMessage({type: 'state', time: data.time, mode, paused, position, positions, rotations,
    speed: Math.hypot(data.qvel[0], data.qvel[1]), upright: data.xmat[body * 9 + 8], command,
    skill: sim?.skill ?? null,
    gyroEnabled: sim ? sim.gyroEnabled : undefined,
    recoveryStatus: sim ? sim.recoveryStatus : undefined,
    jointTargets: controller?.targets ? Array.from(controller.targets) : undefined, supported: controller?.supported,
  }, [position.buffer, positions.buffer, rotations.buffer]);
}
function applyCommand() {
  const desired = mode === 'showcase' ? entry.demoCommand : command;
  if (controller) {
    controller.setCommand(desired);
  } else if (mode === 'manual' && latchedSkill && desired.every(v => Math.abs(v) <= 1e-3)) {
    sim.setSkill(latchedSkill, latchedPose);
  } else {
    latchedSkill = null;
    sim.setSkill(quaddleSkillForCommand(desired));
  }
}
function reset() {
  if (controller) controller.reset(); else sim.reset();
  command = [0, 0, 0];
  latchedSkill = null;
  latchedPose = [0, 0];
  debt = 0;
  applyCommand();
}
function processMessages() {
  for (const message of pending.splice(0)) {
    if (message.type === 'mode' && ['manual', 'showcase'].includes(message.value) && !(entry.kind === 'manual' && message.value === 'showcase')) {
      mode = message.value; command = [0, 0, 0]; latchedSkill = null; applyCommand();
    }
    if (message.type === 'command' && mode === 'manual' && Array.isArray(message.value) && message.value.length === 3 && message.value.every(Number.isFinite)) {
      command = message.value;
      if (message.clearSkill || command.some(v => Math.abs(v) > 1e-3)) latchedSkill = null;
      applyCommand();
    }
    if (message.type === 'skill' && sim && mode === 'manual' && typeof message.token === 'string') {
      const bodyPose = Array.isArray(message.bodyPose) && message.bodyPose.length === 2 && message.bodyPose.every(Number.isFinite)
        ? message.bodyPose : [0, 0];
      command = [0, 0, 0];
      latchedSkill = message.token === 'kup' ? null : message.token;
      latchedPose = bodyPose;
      sim.setSkill(message.token, bodyPose);
    }
    if (message.type === 'gyro' && sim) {
      sim.setGyro(!!message.value);
    }
    if (message.type === 'pause') {
      paused = !!message.value; command = [0, 0, 0]; latchedSkill = null; applyCommand();
    }
    if (message.type === 'visibility') {
      visible = !!message.value; command = [0, 0, 0]; latchedSkill = null; applyCommand();
    }
    if (message.type === 'reset') reset();
    if (message.type === 'push' && !paused && Array.isArray(message.value) && message.value.length === 2 && message.value.every(Number.isFinite)) {
      if (model.nv >= 6 && model.jnt_type[0] === 0 && !controller?.supported) {
        data.qvel[0] += Math.max(-2, Math.min(2, message.value[0]));
        data.qvel[1] += Math.max(-2, Math.min(2, message.value[1]));
        mj.mj_forward(model, data);
      }
    }
    if (message.type === 'joint' && controller?.setJoint && mode === 'manual') controller.setJoint(message.index, message.value);
    if (message.type === 'support' && controller?.setSupported) controller.setSupported(!!message.value);
    if (message.type === 'rate' && [.25, .5, 1].includes(message.value)) rate = message.value;
    if (['pause', 'visibility', 'reset', 'rate'].includes(message.type)) debt = 0;
  }
}
async function tick() {
  try {
    processMessages();
    const now = performance.now();
    if (!paused && visible) {
      debt = Math.min(debt + (now - previous) / 1000 * rate, .04);
      const count = Math.floor(debt / model.opt.timestep);
      if (count) {
        if (controller) await controller.step(count);
        else sim.step(count);
        debt -= count * model.opt.timestep;
      }
    }
    previous = now;
    sendState();
    setTimeout(tick, 16);
  } catch (error) { fail(error); }
}
async function initialize(message) {
  const catalog = await get('models.json', true);
  entry = catalog.find(item => item.id === message.id);
  if (!entry) throw new Error('Unknown model');
  const arenaId = typeof message.arena === 'string' ? message.arena : 'open';
  mode = message.mode === 'manual' || entry.kind === 'manual' ? 'manual' : 'showcase';
  mj = await loadMujoco();
  let geometry;
  const applyArenaToFiles = files => files.map(([name, bytes]) => {
    if (name !== 'scene.xml' || arenaId === 'open') return [name, bytes];
    const xml = injectArenaXml(textDecoder.decode(bytes), entry.id, arenaId);
    return [name, textEncoder.encode(xml)];
  });
  if (entry.adapter === 'quaddle') {
    const [manifest, config, skillLibrary] = await Promise.all([
      get('../quaddle/manifest.json', true),
      get('../quaddle/gait.json', true),
      get('../quaddle/skills_phase2.json', true),
    ]);
    const files = applyArenaToFiles(await Promise.all(manifest.files.map(async name => [name, await get(`../quaddle/${name}`)])));
    sim = createSimulation(mj, files, {...config}, tuneQuaddleSkills(skillLibrary));
    ({model, data} = sim);
    geometry = extractGeometry(model, true);
  } else if (['go2', 'g1', 'pupper', 'microduck'].includes(entry.adapter)) {
    const manifest = entry.adapter === 'go2' ? {files: ['scene.xml']} : await get(`${entry.id}/manifest.json`, true);
    const files = applyArenaToFiles(await Promise.all(manifest.files.map(async name => [name, await get(`${entry.id}/${name}`)])));
    const vfs = new mj.MjVFS();
    try {
      for (const [name, bytes] of files) vfs.addBuffer(name, bytes);
      model = mj.MjModel.from_xml_path('scene.xml', vfs);
    } finally { vfs.delete(); }
    data = new mj.MjData(model);
    const [ort, config, policy] = await Promise.all([
      import('./ort/ort.wasm.min.mjs'), get(`${entry.id}/config.json`, true), get(`${entry.id}/policy.onnx`),
    ]);
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.proxy = false;
    ort.env.wasm.wasmPaths = new URL('./ort/', import.meta.url).href;
    session = await ort.InferenceSession.create(policy, {executionProviders: ['wasm']});
    if (entry.adapter === 'g1') {
      controller = createG1(mj, model, data, config, async (obs, hIn, cIn) => {
        const obsT = new ort.Tensor('float32', obs, [1, entry.observationSize]);
        const hT = new ort.Tensor('float32', hIn, [1, 1, config.hiddenSize]);
        const cT = new ort.Tensor('float32', cIn, [1, 1, config.hiddenSize]);
        let output;
        try {
          output = await session.run({obs: obsT, h_in: hT, c_in: cT});
          return {
            action: Float32Array.from(output.action.data),
            h: Float32Array.from(output.h_out.data),
            c: Float32Array.from(output.c_out.data),
          };
        } finally {
          obsT.dispose(); hT.dispose(); cT.dispose();
          if (output) Object.values(output).forEach(t => t.dispose());
        }
      });
    } else {
      const createController = entry.adapter === 'go2' ? createGo2 : entry.adapter === 'pupper' ? createPupper : createMicroDuck;
      controller = createController(mj, model, data, config, async obs => {
        const tensor = new ort.Tensor('float32', obs, [1, entry.observationSize]);
        let output;
        try {
          output = await session.run({obs: tensor});
          return Float32Array.from(output.action.data);
        } finally {
          tensor.dispose();
          if (output) Object.values(output).forEach(t => t.dispose());
        }
      });
    }
    geometry = extractGeometry(model, entry.adapter !== 'go2');
  } else throw new Error('Unsupported model adapter');
  body = mj.mj_name2id(model, 1, entry.body);
  if (body < 0) throw new Error('Missing tracking body');
  reset();
  postMessage({type: 'ready', geometry, joints: controller?.joints, skills: sim?.availableSkills ?? []});
  previous = performance.now();
  tick();
}
onmessage = ({data: message}) => {
  if (message.type === 'init' && !started) { started = true; initialize(message).catch(fail); }
  else pending.push(message);
};
