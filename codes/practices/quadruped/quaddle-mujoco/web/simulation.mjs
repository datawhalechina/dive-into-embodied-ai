import {JointController} from './controller.mjs';
import {SkillController, THIGH_JOINT_NAMES, bodyPitchRoll} from './skills.mjs';
import {QuaddlePmtgController} from './pmtg.mjs';

// Shared by the browser Worker and the real-WASM Node regression check.
export function createSimulation(mj, files, config, skillLibrary = null, residualOptions = null, pmtgOptions = null) {
  const vfs = new mj.MjVFS();
  let model;
  try {
    for (const [name, bytes] of files) vfs.addBuffer(name, bytes);
    model = mj.MjModel.from_xml_path('scene.xml', vfs);
  } finally { vfs.delete(); }
  const data = new mj.MjData(model);
  const bodyId = mj.mj_name2id(model, 1, 'body');
  const qids = THIGH_JOINT_NAMES.map(name => model.jnt_qposadr[mj.mj_name2id(model, 3, name)]);
  const vids = THIGH_JOINT_NAMES.map(name => model.jnt_dofadr[mj.mj_name2id(model, 3, name)]);
  let residualPolicy = residualOptions?.policy ?? null;
  let residualConfig = residualOptions?.config ?? null;
  let residualEnabled = residualOptions?.enabled ?? true;
  let pmtgPolicy = pmtgOptions?.policy ?? null;
  let pmtgConfig = pmtgOptions?.config ?? null;

  const makeSkillController = () => (
    skillLibrary
      ? new SkillController(skillLibrary, bodyId, 100, {
        qids,
        vids,
        residualPolicy,
        residualConfig,
        residualEnabled,
      })
      : null
  );
  const makePmtgController = () => {
    if (!pmtgConfig) return null;
    const ctrl = new QuaddlePmtgController(pmtgConfig, bodyId, qids, vids, pmtgPolicy);
    ctrl.setResidualEnabled(residualEnabled);
    return ctrl;
  };
  let controller = new JointController(config, bodyId);
  let skillController = makeSkillController();
  let pmtgController = makePmtgController();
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
  const currentSkillLabel = () => {
    if (activeEngine === 'skills' && skillController) return skillController.token;
    if (activeEngine === 'pmtg' && pmtgController) {
      const [vx, vy, wz] = pmtgController.cmd;
      if (Math.abs(vx) <= 0.008 && Math.abs(vy) <= 0.006 && Math.abs(wz) <= 0.04) return 'kup';
      if (Math.abs(vy) > 0.006) return vy > 0 ? 'ksideL' : 'ksideR';
      if (vx > 0.008) return wz > 0.08 ? 'kwkL' : wz < -0.08 ? 'kwkR' : 'kwkF';
      if (vx < -0.008) return wz > 0.08 ? 'kbkL' : wz < -0.08 ? 'kbkR' : 'kbkF';
      return wz > 0 ? 'kvtL' : 'kvtR';
    }
    return null;
  };
  return {
    model, data, geometry,
    get skillController() { return skillController; },
    get pmtgController() { return pmtgController; },
    get availableSkills() { return skillController ? skillController.supportedTokens : []; },
    get mode() {
      if (activeEngine === 'skills' && skillController) {
        return skillController.token === 'kup' || skillController.token === 'calib' ? 'stand' : 'walk';
      }
      if (activeEngine === 'pmtg' && pmtgController) {
        const [vx, vy, wz] = pmtgController.cmd;
        return (Math.abs(vx) <= 0.008 && Math.abs(vy) <= 0.006 && Math.abs(wz) <= 0.04) ? 'stand' : 'walk';
      }
      return controller.mode;
    },
    get skill() { return currentSkillLabel(); },
    get engine() { return activeEngine; },
    get gyroEnabled() { return skillController ? skillController.gyroEnabled : true; },
    get recoveryStatus() { return skillController ? skillController.recoveryStatus : 'idle'; },
    get residualAvailable() {
      return Boolean((pmtgController && pmtgController.hasPolicy) || (skillController && skillController.hasResidualPolicy));
    },
    get residualEnabled() { return residualEnabled; },
    get residualActive() {
      if (activeEngine === 'pmtg' && pmtgController) return pmtgController.residualActive;
      if (activeEngine === 'skills' && skillController) return skillController.residualActive;
      return false;
    },
    setMode(mode) {
      if (!['walk', 'stand'].includes(mode)) throw new Error('Unknown control mode');
      activeEngine = 'legacy';
      controller.mode = mode;
    },
    setVelocity(cmd) {
      if (!pmtgController) throw new Error('PMTG velocity controller not loaded');
      if (activeEngine !== 'pmtg') {
        pmtgController.syncFromCtrl(data.ctrl, data.time);
        activeEngine = 'pmtg';
      }
      pmtgController.setCommand(cmd);
      return true;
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
    setResidualPolicy(policy, cfg = null) {
      residualPolicy = typeof policy === 'function' ? policy : null;
      residualConfig = cfg;
      if (skillController) skillController.setResidualPolicy(residualPolicy, residualConfig);
    },
    setPmtgPolicy(policy) {
      pmtgPolicy = typeof policy === 'function' ? policy : null;
      if (pmtgController) pmtgController.setPolicy(pmtgPolicy);
    },
    setResidualEnabled(enabled) {
      residualEnabled = Boolean(enabled);
      if (skillController) skillController.setResidualEnabled(residualEnabled);
      if (pmtgController) pmtgController.setResidualEnabled(residualEnabled);
    },
    buildRlObservation() {
      if (!skillController) throw new Error('Skill library not loaded');
      return skillController.buildRlObservation(model, data);
    },
    reset() {
      mj.mj_resetData(model, data);
      mj.mj_forward(model, data);
      controller = new JointController(config, bodyId);
      skillController = makeSkillController();
      pmtgController = makePmtgController();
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
    async stepAsync(count = 1) {
      for (let i = 0; i < count; i++) {
        const before = data.time;
        if (activeEngine === 'pmtg' && pmtgController) await pmtgController.updateAsync(model, data, mj);
        else if (activeEngine === 'skills' && skillController) await skillController.updateAsync(model, data, mj);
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
        mode: this.mode,
        skill: currentSkillLabel(),
        engine: activeEngine,
        gyroEnabled: skillController ? skillController.gyroEnabled : true,
        recoveryStatus: skillController ? skillController.recoveryStatus : 'idle',
        residualAvailable: this.residualAvailable,
        residualEnabled: this.residualEnabled,
        residualActive: this.residualActive,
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
