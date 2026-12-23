// Shared arena definitions for the browser simulation worker (MuJoCo XML injection)
// and the Three.js / React frontend (3D goals, collectibles, and scoring).
// All injected MuJoCo elements are static worldbody geoms (zero added joints/DOFs),
// so ONNX policy observation dimensions remain bit-for-bit unchanged.

export const ARENA_IDS = ['open', 'checkpoints', 'slalom', 'terrain'];

const PROFILES = {
  quaddle: {
    fwd: [0, -1],
    left: [1, 0],
    unit: 0.26,
    radius: 0.11,
    propH: 0.085,
    stepH: 0.003,
    stepD: 0.14,
    stepW: 0.28,
    parSec: {checkpoints: 18, slalom: 22, terrain: 16},
  },
  microduck: {
    fwd: [1, 0],
    left: [0, 1],
    unit: 0.62,
    radius: 0.22,
    propH: 0.20,
    stepH: 0.012,
    stepD: 0.34,
    stepW: 0.68,
    parSec: {checkpoints: 16, slalom: 20, terrain: 15},
  },
  'pupper-v3': {
    fwd: [1, 0],
    left: [0, 1],
    unit: 0.88,
    radius: 0.28,
    propH: 0.28,
    stepH: 0.020,
    stepD: 0.44,
    stepW: 0.90,
    parSec: {checkpoints: 15, slalom: 19, terrain: 14},
  },
  go2: {
    fwd: [1, 0],
    left: [0, 1],
    unit: 1.15,
    radius: 0.36,
    propH: 0.42,
    stepH: 0.028,
    stepD: 0.58,
    stepW: 1.25,
    parSec: {checkpoints: 14, slalom: 18, terrain: 13},
  },
  g1: {
    fwd: [1, 0],
    left: [0, 1],
    unit: 1.15,
    radius: 0.40,
    propH: 0.65,
    stepH: 0.026,
    stepD: 0.64,
    stepW: 1.35,
    parSec: {checkpoints: 15, slalom: 19, terrain: 14},
  },
  h1: {
    fwd: [1, 0],
    left: [0, 1],
    unit: 1.30,
    radius: 0.44,
    propH: 0.80,
    stepH: 0.030,
    stepD: 0.72,
    stepW: 1.50,
    parSec: {checkpoints: 15, slalom: 19, terrain: 14},
  },
  'h1-2': {
    fwd: [1, 0],
    left: [0, 1],
    unit: 1.30,
    radius: 0.44,
    propH: 0.80,
    stepH: 0.030,
    stepD: 0.72,
    stepW: 1.50,
    parSec: {checkpoints: 15, slalom: 19, terrain: 14},
  },
};

export function arenaProfile(modelId) {
  return PROFILES[modelId] ?? PROFILES.go2;
}

function toWorld(profile, along, lateral) {
  return [
    Number((along * profile.fwd[0] + lateral * profile.left[0]).toFixed(4)),
    Number((along * profile.fwd[1] + lateral * profile.left[1]).toFixed(4)),
  ];
}

function boxHalfSize(profile, alongLen, lateralLen, height) {
  const fwdX = Math.abs(profile.fwd[0]) > 0.5;
  const sx = (fwdX ? alongLen : lateralLen) / 2;
  const sy = (fwdX ? lateralLen : alongLen) / 2;
  const sz = height / 2;
  return [Number(sx.toFixed(4)), Number(sy.toFixed(4)), Number(sz.toFixed(4))];
}

/**
 * Build deterministic arena layout for a given robot and arena id.
 * @param {string} modelId
 * @param {'open'|'checkpoints'|'slalom'|'terrain'} arenaId
 */
export function buildArena(modelId, arenaId = 'open') {
  const p = arenaProfile(modelId);
  const u = p.unit;
  const id = ARENA_IDS.includes(arenaId) ? arenaId : 'open';
  const geoms = [];
  const targets = [];
  let ordered = true;

  const addPylon = (name, along, lateral, radiusScale = 0.09, heightScale = 1.0, rgba = '0.92 0.42 0.16 1') => {
    const [x, y] = toWorld(p, along, lateral);
    const r = Number((u * radiusScale).toFixed(4));
    const h = Number((p.propH * heightScale).toFixed(4));
    geoms.push({
      name,
      type: 'cylinder',
      pos: [x, y, Number((h / 2).toFixed(4))],
      size: [r, Number((h / 2).toFixed(4))],
      rgba,
    });
  };

  const addBox = (name, along, lateral, zBottom, alongLen, lateralLen, height, rgba = '0.36 0.44 0.55 1') => {
    const [x, y] = toWorld(p, along, lateral);
    const size = boxHalfSize(p, alongLen, lateralLen, height);
    geoms.push({
      name,
      type: 'box',
      pos: [x, y, Number((zBottom + height / 2).toFixed(4))],
      size,
      rgba,
    });
  };

  const addTarget = (tid, kind, along, lateral, z = 0, bonus = 100) => {
    const [x, y] = toWorld(p, along, lateral);
    targets.push({
      id: tid,
      kind,
      pos: [x, y, Number(z.toFixed(4))],
      radius: Number((p.radius * (kind === 'finish' ? 1.15 : 1.0)).toFixed(4)),
      points: bonus,
    });
  };

  if (id === 'checkpoints') {
    ordered = true;
    // Start and finish flank posts (well outside the path for visual framing)
    addPylon('arena_start_l', 0.35 * u, 0.72 * u, 0.06, 0.75, '0.16 0.55 0.92 1');
    addPylon('arena_start_r', 0.35 * u, -0.72 * u, 0.06, 0.75, '0.16 0.55 0.92 1');
    addPylon('arena_finish_l', 4.6 * u, 0.78 * u, 0.075, 1.15, '0.13 0.70 0.44 1');
    addPylon('arena_finish_r', 4.6 * u, -0.78 * u, 0.075, 1.15, '0.13 0.70 0.44 1');

    addTarget('cp1', 'gate', 0.95 * u, 0.0, 0, 100);
    addTarget('cp2', 'gate', 1.85 * u, 0.58 * u, 0, 120);
    addTarget('cp3', 'gate', 2.80 * u, -0.52 * u, 0, 140);
    addTarget('cp4', 'gate', 3.70 * u, 0.44 * u, 0, 160);
    addTarget('cp5', 'finish', 4.60 * u, 0.0, 0, 250);
  } else if (id === 'slalom') {
    ordered = true;
    // Physical MuJoCo center pylons to weave around + chicane channel before finish
    addPylon('arena_cone_1', 1.05 * u, 0.0, 0.11, 1.0, '0.94 0.41 0.16 1');
    addPylon('arena_cone_2', 2.15 * u, 0.0, 0.11, 1.0, '0.94 0.41 0.16 1');
    addPylon('arena_cone_3', 3.25 * u, 0.0, 0.11, 1.0, '0.94 0.41 0.16 1');
    // Side bumper blocks creating a physical finish chicane
    addBox('arena_wall_l', 4.05 * u, 0.78 * u, 0, 0.36 * u, 0.24 * u, p.propH * 0.72, '0.32 0.41 0.53 1');
    addBox('arena_wall_r', 4.05 * u, -0.78 * u, 0, 0.36 * u, 0.24 * u, p.propH * 0.72, '0.32 0.41 0.53 1');
    addPylon('arena_goal_l', 4.75 * u, 0.68 * u, 0.075, 1.15, '0.13 0.70 0.44 1');
    addPylon('arena_goal_r', 4.75 * u, -0.68 * u, 0.075, 1.15, '0.13 0.70 0.44 1');

    addTarget('sl1', 'gate', 1.05 * u, 0.62 * u, 0, 120);
    addTarget('sl2', 'gate', 2.15 * u, -0.62 * u, 0, 140);
    addTarget('sl3', 'gate', 3.25 * u, 0.62 * u, 0, 160);
    addTarget('sl4', 'finish', 4.75 * u, 0.0, 0, 280);
  } else if (id === 'terrain') {
    ordered = false;
    // Physical 3-tier climbable staircase + summit plateau + side stepping pad
    const startAlong = 0.85 * u;
    const d = p.stepD;
    const w = p.stepW;
    const h = p.stepH;
    addBox('arena_step_1', startAlong + 0.5 * d, 0, 0, d, w, h, '0.52 0.60 0.70 1');
    addBox('arena_step_2', startAlong + 1.5 * d, 0, 0, d, w, 2 * h, '0.45 0.54 0.66 1');
    addBox('arena_step_3', startAlong + 2.8 * d, 0, 0, 1.6 * d, w, 3 * h, '0.36 0.47 0.61 1');
    // Flanking physical side pads (collectible islands)
    addBox('arena_pad_l', startAlong + 1.1 * d, 0.95 * u, 0, 0.95 * d, 0.75 * d, h, '0.42 0.56 0.68 1');
    addBox('arena_pad_r', startAlong + 1.8 * d, -0.95 * u, 0, 0.95 * d, 0.75 * d, h, '0.42 0.56 0.68 1');

    addTarget('cr1', 'crystal', startAlong + 0.5 * d, 0, h, 100);
    addTarget('cr2', 'crystal', startAlong + 1.5 * d, 0, 2 * h, 140);
    addTarget('cr3', 'crystal', startAlong + 2.8 * d, 0, 3 * h, 220);
    addTarget('cr4', 'crystal', startAlong + 1.1 * d, 0.95 * u, h, 150);
    addTarget('cr5', 'crystal', startAlong + 1.8 * d, -0.95 * u, h, 150);
  }

  return {
    id,
    modelId,
    ordered,
    unit: u,
    propH: p.propH,
    parSec: p.parSec[id] ?? 18,
    geoms,
    targets,
  };
}

/**
 * Inject static worldbody geoms for the selected arena into a MuJoCo XML string.
 * Leaves open arena untouched and preserves exact joint/DOF counts.
 */
export function injectArenaXml(xml, modelId, arenaId = 'open') {
  const arena = buildArena(modelId, arenaId);
  if (!arena.geoms.length) return xml;
  const closeIdx = xml.lastIndexOf('</worldbody>');
  if (closeIdx < 0) throw new Error('scene.xml is missing </worldbody>');
  const snippet = arena.geoms
    .map(g =>
      `    <geom name="${g.name}" type="${g.type}" pos="${g.pos.join(' ')}" size="${g.size.join(' ')}" rgba="${g.rgba}" contype="1" conaffinity="3" friction="0.9 0.005 0.0001" group="0" />`
    )
    .join('\n');
  return `${xml.slice(0, closeIdx)}\n${snippet}\n  ${xml.slice(closeIdx)}`;
}
