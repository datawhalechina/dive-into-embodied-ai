// Exercise the browser worker's message protocol using the same assets and WASM
// engines in Node. This does not replace visual/browser interaction checks.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Worker, isMainThread, parentPort} from 'node:worker_threads';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import quaddleAssets from './docusaurus-quaddle.cjs';
import {generateSimulationAssets} from './simulation-assets.cjs';

if (!isMainThread) {
  globalThis.onmessage = null;
  globalThis.postMessage = (message, transfer) => parentPort.postMessage(message, transfer);
  globalThis.fetch = async url => {
    assert.equal(new URL(url).protocol, 'file:');
    return new Response(await fs.readFile(new URL(url)));
  };
  parentPort.on('message', data => globalThis.onmessage?.({data}));
  await import('../static/simulation-assets/worker.mjs');
  parentPort.postMessage({type: 'boot'});
} else {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  await quaddleAssets({siteDir: root}).loadContent();
  generateSimulationAssets(root);
  for (const id of ['go2', 'g1', 'h1', 'h1-2', 'pupper-v3', 'microduck', 'quaddle']) {
    const worker = new Worker(new URL(import.meta.url));
    const wait = predicate => new Promise((resolve, reject) => {
      const timer = setTimeout(() => done(new Error(`${id}: worker timed out`)), 45000);
      function done(error, value) {
        clearTimeout(timer); worker.off('message', message); worker.off('error', failed);
        if (error) reject(error); else resolve(value);
      }
      const failed = error => done(error);
      const message = value => {
        if (value.type === 'error') done(new Error(value.detail));
        else if (predicate(value)) done(null, value);
      };
      worker.on('message', message); worker.on('error', failed);
    });
    const send = message => worker.postMessage(message);
    try {
      await wait(m => m.type === 'boot');
      const loaded = wait(m => m.type === 'ready');
      send({type: 'init', id, mode: 'showcase'});
      const ready = await loaded;
      assert(ready.geometry.length > 0);
      const moving = await wait(m => m.type === 'state' && m.time > .1);
      assert.equal(moving.mode, 'showcase');
      send({type: 'pause', value: true});
      const paused = await wait(m => m.type === 'state' && m.paused);
      const next = await wait(m => m.type === 'state');
      assert.equal(next.time, paused.time);
      send({type: 'reset'});
      const reset = await wait(m => m.type === 'state' && m.time === 0);
      assert(reset.paused, 'Reset must preserve pause');
      send({type: 'mode', value: 'manual'});
      send({type: 'command', value: [.2, 0, 0]});
      await wait(m => m.type === 'state' && m.command[0] === .2);
      if (['go2', 'g1', 'h1', 'h1-2', 'pupper-v3', 'microduck'].includes(id)) {
        send({type: 'pause', value: false});
        send({type: 'push', value: [0, .25]});
        const pushed = await wait(m => m.type === 'state' && m.time > .05 && Number.isFinite(m.speed));
        assert(pushed.upright > .5, `${id}: must remain valid after push`);
      }
      if (id === 'quaddle') {
        assert.equal(ready.skills.length, 46, 'quaddle worker must expose all 46 Phase-1+2 skills');
        assert.equal(ready.residualAvailable, true, 'quaddle worker must load 52D Residual PPO ONNX');
        assert.equal(moving.activeCombo, 'ppo_showcase', 'quaddle showcase must run ppo_showcase combo');
        assert.equal(moving.residualActive, true, 'quaddle showcase must actively run 52D Residual PPO');
        send({type: 'pause', value: false});
        send({type: 'combo', id: 'ppo_switch'});
        const comboState = await wait(m => m.type === 'state' && m.activeCombo === 'ppo_switch' && m.residualActive === true && m.time > .1);
        assert(comboState.upright > .9, 'quaddle ppo_switch combo must stay upright');
        send({type: 'residual', value: false});
        const resOff = await wait(m => m.type === 'state' && m.residualEnabled === false && m.residualActive === false);
        assert.equal(resOff.residualEnabled, false);
        send({type: 'residual', value: true});
        await wait(m => m.type === 'state' && m.residualEnabled === true);
        send({type: 'push', value: [0.18, 0]});
        const pushed = await wait(m => m.type === 'state' && m.time > resOff.time + .08 && Number.isFinite(m.speed));
        assert(pushed.upright > .85, 'quaddle must stay upright after 0.18 m/s lateral push');
        send({type: 'skill', token: 'khi'});
        const waving = await wait(m => m.type === 'state' && m.skill === 'khi' && m.time > pushed.time + .1);
        assert(waving.upright > .85, 'quaddle khi skill must stay valid');
        send({type: 'command', value: [0, 0, 0], clearSkill: true});
        const settled = await wait(m => m.type === 'state' && m.skill === 'kup' && m.time > waving.time + .3);
        const startY = settled.position[1];
        const tFwd = settled.time;
        send({type: 'command', value: [0.15, 0, 0]});
        const fwd = await wait(m => m.type === 'state' && m.time >= tFwd + 1.1);
        assert.equal(fwd.residualActive, true, 'quaddle manual forward walk must run PMTG PPO');
        assert(startY - fwd.position[1] > .05, `quaddle fast gear must advance smoothly within 1.1s (got ${((startY - fwd.position[1]) * 100).toFixed(2)} cm)`);
        assert(fwd.upright > .9, 'quaddle must stay upright while walking forward');
        const revY = fwd.position[1];
        const tRev = fwd.time;
        send({type: 'command', value: [-0.12, 0, 0]});
        const rev = await wait(m => m.type === 'state' && m.time >= tRev + 1.2);
        assert.equal(rev.residualActive, true, 'quaddle manual reverse walk must run PMTG PPO');
        assert(rev.position[1] - revY > .03, `quaddle must reverse within 1.2s (got ${((rev.position[1] - revY) * 100).toFixed(2)} cm)`);
        assert(rev.upright > .9, 'quaddle must stay upright while reversing');
        send({type: 'command', value: [0, 0, 0], clearSkill: true});
      }
      send({type: 'visibility', value: false});
      send({type: 'pause', value: false});
      const hidden = await wait(m => m.type === 'state' && !m.paused && m.command.every(v => v === 0));
      const hiddenNext = await wait(m => m.type === 'state');
      assert.equal(hidden.time, hiddenNext.time);
      send({type: 'visibility', value: true});
      await wait(m => m.type === 'state' && m.time > hidden.time);
      console.log(`${id}: worker load, modes, pause/reset, visibility and input clearing passed.`);
    } finally { await worker.terminate(); }
  }

  // Verify gamified physical obstacle arenas load and step cleanly inside the real Worker
  for (const [id, arena] of [['go2', 'slalom'], ['quaddle', 'terrain']]) {
    const worker = new Worker(new URL(import.meta.url));
    const wait = predicate => new Promise((resolve, reject) => {
      const timer = setTimeout(() => done(new Error(`${id}/${arena}: worker timed out`)), 45000);
      function done(error, value) {
        clearTimeout(timer); worker.off('message', message); worker.off('error', failed);
        if (error) reject(error); else resolve(value);
      }
      const failed = error => done(error);
      const message = value => {
        if (value.type === 'error') done(new Error(value.detail));
        else if (predicate(value)) done(null, value);
      };
      worker.on('message', message); worker.on('error', failed);
    });
    try {
      await wait(m => m.type === 'boot');
      const loaded = wait(m => m.type === 'ready');
      worker.postMessage({type: 'init', id, mode: 'manual', arena});
      const ready = await loaded;
      assert(ready.geometry.length > 20, `${id}/${arena}: arena obstacle geometry must be included`);
      const stepped = await wait(m => m.type === 'state' && m.time > .15);
      assert(stepped.upright > .85, `${id}/${arena}: robot must remain upright in challenge arena`);
      console.log(`${id}/${arena}: challenge arena load and stepping passed.`);
    } finally { await worker.terminate(); }
  }
}
