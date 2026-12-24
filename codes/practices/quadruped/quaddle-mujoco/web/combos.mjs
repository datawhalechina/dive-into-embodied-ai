// Curated multi-skill & continuous PMTG velocity combination routines for Petoi Quaddle.
// Steps may specify either a smooth continuous PMTG velocity `cmd: [vx, vy, wz]` or a
// discrete Petoi skill `token` (e.g. `khi`, `kqDance`, `khds`, `krc`).

export const QUADDLE_COMBOS = [
  {
    id: 'ppo_showcase',
    loop: true,
    steps: [
      {cmd: [0.15, 0, 0], token: 'kwkF', duration: 2.8},
      {cmd: [0.11, 0, 0.65], token: 'kwkL', duration: 2.4},
      {cmd: [0.11, 0, -0.65], token: 'kwkR', duration: 2.4},
      {cmd: [0, 0, 1.15], token: 'kvtL', duration: 2.2},
      {token: 'khi', duration: 3.0},
      {cmd: [-0.12, 0, 0], token: 'kbkF', duration: 2.2},
      {token: 'kqDance', duration: 2.8},
      {cmd: [0, 0, 0], token: 'kup', duration: 1.0},
    ],
  },
  {
    id: 'ppo_switch',
    loop: false,
    steps: [
      {cmd: [0.15, 0, 0], token: 'kwkF', duration: 3.0},
      {cmd: [0, 0, 1.15], token: 'kvtL', duration: 2.4},
      {cmd: [-0.12, 0, 0], token: 'kbkF', duration: 3.0},
      {cmd: [0, 0, -1.15], token: 'kvtR', duration: 2.4},
      {cmd: [0, 0, 0], token: 'kup', duration: 1.0},
    ],
  },
  {
    id: 'ppo_carousel',
    loop: false,
    steps: [
      {token: 'kcrF', duration: 2.8},
      {token: 'ktrF', duration: 2.8},
      {cmd: [0, 0.045, 0], token: 'ksideL', duration: 2.6},
      {cmd: [0, -0.045, 0], token: 'ksideR', duration: 2.6},
      {cmd: [0, 0, 0], token: 'kup', duration: 1.0},
    ],
  },
  {
    id: 'stunt_routine',
    loop: false,
    steps: [
      {token: 'khi', duration: 3.0},
      {token: 'khds', duration: 2.8},
      {token: 'kqBiped', duration: 2.8},
      {token: 'kqDance', duration: 3.0},
      {token: 'krest', duration: 1.8},
      {token: 'krc', duration: 2.2},
      {token: 'kup', duration: 1.0},
    ],
  },
];

export const QUADDLE_COMBO_MAP = Object.fromEntries(QUADDLE_COMBOS.map(item => [item.id, item]));

export function evaluateComboAt(comboId, elapsedSec, loopOverride = null) {
  const combo = QUADDLE_COMBO_MAP[comboId];
  if (!combo || !combo.steps.length) return null;
  const total = combo.steps.reduce((acc, s) => acc + s.duration, 0);
  const loop = loopOverride === null ? combo.loop : Boolean(loopOverride);
  if (!loop && elapsedSec >= total) {
    return {done: true, cmd: [0, 0, 0], token: 'kup', stepIndex: combo.steps.length - 1, totalSteps: combo.steps.length};
  }
  const t = loop ? ((elapsedSec % total) + total) % total : Math.max(0, elapsedSec);
  let acc = 0;
  for (let i = 0; i < combo.steps.length; i++) {
    acc += combo.steps[i].duration;
    if (t < acc || i === combo.steps.length - 1) {
      const s = combo.steps[i];
      return {done: false, cmd: s.cmd ?? null, token: s.token, stepIndex: i, totalSteps: combo.steps.length};
    }
  }
  return {done: true, cmd: [0, 0, 0], token: 'kup', stepIndex: combo.steps.length - 1, totalSteps: combo.steps.length};
}
