import {JointController} from './controller.mjs';
import {SkillController, bodyPitchRoll} from './skills.mjs';

// Shared by the browser Worker and the real-WASM Node regression check.
export function createSimulation(mj, files, config, skillLibrary = null) {
  const vfs = new mj.MjVFS();
  let model;
  try {
    for (const [name, bytes] of files) vfs.addBuffer(name, bytes);
    model = mj.MjModel.from_xml_path('scene.xml', vfs);
  } finally { vfs.delete(); }
  const data = new mj.MjData(model);
  const bodyId = mj.mj_name2id(model, 1, 'body');
  let controller = new JointController(config, bodyId);
  let skillController = skillLibrary ? new SkillController(skillLibrary, bodyId) : null;
  let activeEngine = 'legacy';
  mj.mj_forward(model, data);
  const geometry = [];
  // Render the visual meshes only. Ground is drawn by the frontend; collision
  // proxies remain active in MuJoCo but invisible, just like the Python viewer.
  for (let id = 0; id < model.ngeom; id++) {
    if (model.geom_type[id] !== 7 || model.geom_group[id] === 3) continue;
    const mesh = model.geom_dataid[id];
    const va = 3 * model.mesh_vertadr[mesh], fa = 3 * model.mesh_faceadr[mesh];
    geometry.push({id, mesh,
      vertices: model.mesh_vert.slice(va, va + 3 * model.mesh_vertnum[mesh]),
      faces: model.mesh_face.slice(fa, fa + 3 * model.mesh_facenum[mesh]),
      color: model.geom_rgba.slice(id * 4, id * 4 + 4)});
  }
  return {
    model, data, geometry,
    get availableSkills() { return skillController ? skillController.supportedTokens : []; },
    get mode() {
      if (activeEngine === 'skills' && skillController) {
        return skillController.token === 'kup' || skillController.token === 'calib' ? 'stand' : 'walk';
      }
      return controller.mode;
    },
    get skill() { return activeEngine === 'skills' && skillController ? skillController.token : null; },
    get gyroEnabled() { return skillController ? skillController.gyroEnabled : true; },
    get recoveryStatus() { return skillController ? skillController.recoveryStatus : 'idle'; },
    setMode(mode) {
      if (!['walk', 'stand'].includes(mode)) throw new Error('Unknown control mode');
      activeEngine = 'legacy';
      controller.mode = mode;
    },
    setSkill(token, bodyPose = [0, 0]) {
      if (!skillController) throw new Error('Skill library not loaded');
      if (activeEngine !== 'skills') {
        skillController.syncFromCtrl(data.ctrl, data.time);
        activeEngine = 'skills';
      }
      const ok = skillController.setCommand(token, data, bodyPose);
      if (!ok) throw new Error(`Unknown skill token: ${token}`);
      return true;
    },
    setGyro(enabled) {
      if (skillController) skillController.gyroEnabled = Boolean(enabled);
    },
    reset() {
      mj.mj_resetData(model, data);
      mj.mj_forward(model, data);
      controller = new JointController(config, bodyId);
      if (skillLibrary) skillController = new SkillController(skillLibrary, bodyId);
      activeEngine = 'legacy';
    },
    step(count = 1) {
      for (let i = 0; i < count; i++) {
        const before = data.time;
        if (activeEngine === 'skills' && skillController) skillController.update(data);
        else controller.update(data);
        mj.mj_step(model, data);
        if (data.time <= before || !data.qpos.every(Number.isFinite)) throw new Error('仿真状态异常，请重置后重试。');
      }
      // Publish transforms for the final qpos, not the previous physics substep.
      mj.mj_forward(model, data);
    },
    snapshot() {
      const [pitch, roll] = bodyPitchRoll(data, bodyId);
      return {
        time: data.time,
        mode: activeEngine === 'skills' && skillController
          ? (skillController.token === 'kup' || skillController.token === 'calib' ? 'stand' : 'walk')
          : controller.mode,
        skill: activeEngine === 'skills' && skillController ? skillController.token : null,
        gyroEnabled: skillController ? skillController.gyroEnabled : true,
        recoveryStatus: skillController ? skillController.recoveryStatus : 'idle',
        pitchDeg: (pitch * 180) / Math.PI,
        rollDeg: (roll * 180) / Math.PI,
        position: data.qpos.slice(0, 3),
        speed: Math.hypot(data.qvel[0], data.qvel[1]),
        upright: data.xmat[bodyId * 9 + 8],
        positions: data.geom_xpos.slice(),
        rotations: data.geom_xmat.slice(),
      };
    },
    dispose() { data.delete(); model.delete(); },
  };
}
