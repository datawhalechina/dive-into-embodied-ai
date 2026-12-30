const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const domino = require('@mixmark-io/domino');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const walk = dir => fs.readdirSync(path.join(root, dir), {withFileTypes: true})
  .flatMap(entry => entry.isDirectory() ? walk(`${dir}/${entry.name}`) : [`${dir}/${entry.name}`]);
const placeholders = text => [...new Set([...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]))].sort();
const parse = file => domino.createDocument(read(file));
const elements = (node, selector) => Array.from(node.querySelectorAll(selector));
const attributes = (node, selector, name) => elements(node, selector).map(element => element.getAttribute(name));
const anchors = (node, selector = '[id]') => attributes(node, selector, 'id').sort();
// React useId values label interactive demos; only heading permalinks are shared URLs.
const sectionAnchors = node => elements(node, 'h2[id], h3[id], h4[id], h5[id], h6[id]')
  .filter(heading => heading.querySelector('.hash-link')).map(heading => heading.id).sort();
const hasHan = text => /\p{Script=Han}/u.test(text);

// Follow the configured locales so a future language cannot silently escape checks.
let locales;
let defaultLocale;
const config = ts.createSourceFile('docusaurus.config.ts', read('docusaurus.config.ts'), ts.ScriptTarget.Latest, true);
function readConfig(node) {
  if (ts.isPropertyAssignment(node)) {
    if (node.name.getText(config) === 'locales' && ts.isArrayLiteralExpression(node.initializer)) {
      locales = node.initializer.elements.map(element => element.text);
    }
    if (node.name.getText(config) === 'defaultLocale') defaultLocale = node.initializer.text;
  }
  ts.forEachChild(node, readConfig);
}
readConfig(config);
assert.equal(defaultLocale, 'zh-Hans');
assert.deepEqual(locales, ['zh-Hans', 'en', 'it']);
const translatedLocales = locales.filter(locale => locale !== defaultLocale);
const catalogs = Object.fromEntries(translatedLocales.map(locale => [locale, JSON.parse(read(`i18n/${locale}/code.json`))]));

const sources = [
  'src/pages/index.tsx',
  'src/components/HeroInteractiveStage/index.tsx',
  'src/components/HomepageFeatures/index.tsx',
  'src/components/HomepageProjects/index.tsx',
  'src/components/PageMarkdown/index.tsx',
  'src/components/TranslationNotice/index.tsx',
  'src/components/ReadingProgressBar/index.tsx',
  'src/components/ChapterCheckIn/index.tsx',
  'src/components/SimulationLab/messages.ts',
  'src/components/QuaddleSimulator/messages.ts',
  'src/components/LearningHub/messages.ts',
  'src/components/LabsArcade/messages.ts',
  ...walk('src/theme/DocItem/TOC').filter(file => /\.tsx?$/.test(file)),
  ...walk('src/components/docs/introduction').filter(file => /\.tsx?$/.test(file)),
  ...walk('src/components/docs/practices/RuaSafetyPlayground').filter(file => /\.tsx?$/.test(file)),
  ...walk('src/components/docs/practices/BimanualImpedancePlayground').filter(file => /\.tsx?$/.test(file)),
  ...walk('src/components/docs/practices/LipmBalancePlayground').filter(file => /\.tsx?$/.test(file)),
  ...walk('src/components/docs/practices/VlnTopoPlayground').filter(file => /\.tsx?$/.test(file)),
  ...walk('src/components/docs/practices/MpcNavPlayground').filter(file => /\.tsx?$/.test(file)),
  ...walk('src/components/docs/practices/WholeBodyIkPlayground').filter(file => /\.tsx?$/.test(file)),
  ...walk('src/components/docs/practices/RekepConstraintPlayground').filter(file => /\.tsx?$/.test(file)),
  ...walk('src/components/docs/practices/SafetyEnvelopePlayground').filter(file => /\.tsx?$/.test(file)),
  ...walk('src/components/docs/practices/CbfSafetyFilterPlayground').filter(file => /\.tsx?$/.test(file)),
  ...walk('src/components/docs/practices/AsyncRuaLatencyPlayground').filter(file => /\.tsx?$/.test(file)),
  ...walk('src/components/docs/practices/SysidActuatorPlayground').filter(file => /\.tsx?$/.test(file)),
  'src/components/docs/practices/MicroDuckLesson/index.jsx',
  ...walk('src/components/docs/foundations/vla/TriRateTimelinePlayground').filter(file => /\.tsx?$/.test(file)),
  ...walk('src/components/docs/foundations/vla/ActionChunkingPlayground').filter(file => /\.tsx?$/.test(file)),
  ...walk('src/components/docs/tutorial/simulation/gymnasium/CartPolePyodide').filter(file => /\.[jt]sx?$/.test(file)),
  'src/components/docs/tutorial/rl/dqn/DqnViz/index.jsx',
];
let checked = 0;
function checkMessage(file, key, message) {
  for (const locale of translatedLocales) {
    const translation = catalogs[locale][key]?.message;
    assert(translation?.trim(), `${file}: missing ${locale} translation for ${key}`);
    assert(!hasHan(translation), `${file}: untranslated ${locale} message: ${key}`);
    assert.deepEqual(placeholders(translation), placeholders(message), `${file}: mismatched ${locale} placeholders: ${key}`);
  }
  checked++;
}
for (const file of sources) {
  const source = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true);
  function visit(node) {
    if (ts.isCallExpression(node) && node.expression.getText(source) === 'translate') {
      const descriptor = node.arguments[0];
      assert(ts.isObjectLiteralExpression(descriptor), `${file}: translation must be statically extractable`);
      const fields = Object.fromEntries(descriptor.properties.filter(ts.isPropertyAssignment)
        .map(prop => [prop.name.getText(source), prop.initializer.text]));
      checkMessage(file, fields.id ?? fields.message, fields.message ?? '');
    }
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText(source) === 'Translate') {
      const id = node.openingElement.attributes.properties.find(prop => prop.name?.getText(source) === 'id');
      const message = node.children.find(child => ts.isJsxExpression(child) && child.expression && ts.isStringLiteral(child.expression));
      assert(id && message, `${file}: Translate needs a static id and message`);
      checkMessage(file, id.initializer.text, message.expression.text);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}

// Catch catalog drift, including navigation/footer/sidebar messages outside React.
for (const relative of ['code.json', 'docusaurus-theme-classic/navbar.json', 'docusaurus-theme-classic/footer.json', 'docusaurus-plugin-content-docs/current.json']) {
  const english = JSON.parse(read(`i18n/en/${relative}`));
  for (const locale of translatedLocales) {
    const messages = JSON.parse(read(`i18n/${locale}/${relative}`));
    for (const [key, value] of Object.entries(english)) {
      assert(messages[key]?.message?.trim(), `${locale}/${relative}: missing ${key}`);
      assert(!hasHan(messages[key].message), `${locale}/${relative}: untranslated ${key}`);
      assert.deepEqual(placeholders(messages[key].message), placeholders(value.message), `${locale}/${relative}: placeholders for ${key}`);
    }
  }
}
// Local search has no bundled Italian catalog.
const searchKeys = Object.keys(JSON.parse(read('node_modules/@easyops-cn/docusaurus-search-local/dist/locales/zh-Hans.json')));
for (const locale of ['it']) {
  for (const key of searchKeys) assert(catalogs[locale][key]?.message, `${locale}: missing search translation ${key}`);
}

const baseUrl = '/dive-into-embodied-ai/';
const prefix = locale => locale === defaultLocale ? '' : `${locale}/`;
const chinese = parse('build/index.html');
const chineseMain = chinese.querySelector('main');
assert(chineseMain, 'The Chinese homepage must render on the server');
assert(!chinese.querySelector('[data-translation-notice]'), 'Chinese must not show a translation notice');
const docs = walk('build/docs').filter(file => file.endsWith('.html'));
const translatedPages = [
  ...walk('build/docs/introduction').filter(file => file.endsWith('.html')),
  'build/docs/practices/intro.html',
  'build/docs/practices/amd/intro.html',
  'build/docs/practices/amd/unitree-rl-mjx.html',
  'build/docs/practices/amd/unitree-rl-mjx/environment-setup.html',
  'build/docs/practices/amd/unitree-rl-mjx/training.html',
  'build/docs/practices/amd/unitree-rl-mjx/sim2sim.html',
  'build/docs/practices/amd/pupper-control/intro.html',
  'build/docs/practices/amd/pupper-control/vla.html',
  'build/docs/overview/embodied-ai-roadmap.html',
  'build/docs/overview/embodied-debugging-playbook.html',
  'build/docs/foundations/rl-for-robotics/quick-reference.html',
  'build/docs/foundations/robotics-and-ros2/intro.html',
  'build/docs/foundations/robotics-and-ros2/course_introduction.html',
  'build/docs/foundations/robotics-and-ros2/kinematics_transform.html',
  'build/docs/foundations/robotics-and-ros2/fk_ik_implementation.html',
  'build/docs/foundations/robotics-and-ros2/ros2_engineering_basics.html',
  'build/docs/foundations/robotics-and-ros2/topics.html',
  'build/docs/foundations/robotics-and-ros2/services_actions.html',
  'build/docs/foundations/robotics-and-ros2/parameters_launch.html',
  'build/docs/foundations/robotics-and-ros2/tf2.html',
  'build/docs/foundations/robotics-and-ros2/urdf_and_rsp.html',
  'build/docs/foundations/robotics-and-ros2/moveit2_basics.html',
  'build/docs/foundations/robotics-and-ros2/moveit2_project.html',
  'build/docs/foundations/robotics-and-ros2/summary_and_next_steps.html',
  'build/docs/practices/quadruped/quaddle-mujoco/controller-skills.html',
  'build/docs/foundations/controllers/intro.html',
  'build/docs/foundations/controllers/feedback-pid.html',
  'build/docs/foundations/controllers/pid-engineering.html',
  'build/docs/foundations/controllers/state-space-lqr.html',
  'build/docs/foundations/controllers/trajectory-tracking.html',
  'build/docs/foundations/controllers/mpc.html',
  'build/docs/foundations/controllers/impedance-force-control.html',
  'build/docs/foundations/controllers/integration.html',
  'build/docs/foundations/controllers/practice-roadmap.html',
  'build/docs/foundations/controllers/optimal-control-and-motion-gen-stack.html',
  'build/docs/foundations/simulation/intro.html',
  'build/docs/foundations/simulation/isaac_sim.html',
  'build/docs/foundations/simulation/mujoco.html',
  'build/docs/foundations/simulation/mjcf-element.html',
  'build/docs/foundations/simulation/gymnasium.html',
  'build/docs/foundations/simulation/pybullet.html',
  'build/docs/foundations/simulation/gpu-simulators-and-world-models.html',
  'build/docs/foundations/simulation/newton-physics-and-nextgen-benchmarks.html',
  'build/docs/foundations/vlm/intro.html',
  'build/docs/foundations/vlm/transformer.html',
  'build/docs/foundations/vlm/llm_and_generation.html',
  'build/docs/foundations/vlm/vit_and_visual_representation.html',
  'build/docs/foundations/vlm/visual_encoders_and_alignment.html',
  'build/docs/foundations/vlm/multimodal_fusion_and_vlm.html',
  'build/docs/foundations/vlm/vlm_to_vla.html',
  'build/docs/foundations/vla/vla-intro.html',
  'build/docs/foundations/vla/vla_landscape.html',
  'build/docs/foundations/vla/rt1_architecture.html',
  'build/docs/foundations/vla/diffusion_policy.html',
  'build/docs/foundations/vla/pi0_foundation_model.html',
  'build/docs/foundations/vla/pi05_open_world.html',
  'build/docs/foundations/vla/rtc_realtime_execution.html',
  'build/docs/foundations/vla/pi06_online_learning.html',
  'build/docs/foundations/vla/pi07_steerable_emergence.html',
  'build/docs/foundations/vla/edge-deployment-and-tri-rate-architecture.html',
  'build/docs/foundations/vla/open-weights-vla-and-humanoid-models.html',
  'build/docs/foundations/vla/bimanual-and-loco-manipulation.html',
  'build/docs/foundations/vla/human-video-and-cross-embodiment-data.html',
  'build/docs/foundations/vla/tactile-and-force-aware-vla.html',
  'build/docs/foundations/vla/deformable-object-manipulation.html',
  'build/docs/foundations/vla/action-reasoning-and-nextgen-open-vlas.html',
  'build/docs/foundations/vla/vla-rl-post-training.html',
  'build/docs/foundations/vla/spatial-3d-and-memory-vlas.html',
  'build/docs/foundations/vla/adaptive-action-chunking-and-correction.html',
  'build/docs/foundations/vla/vla-inference-acceleration-and-quantization.html',
  'build/docs/foundations/vla/fast-flow-and-consistency-policies.html',
  'build/docs/foundations/world-model/intro.html',
  'build/docs/foundations/world-model/survey-and-map.html',
  'build/docs/foundations/rl-for-robotics/intro.html',
  'build/docs/foundations/agentic-robotics/intro.html',
  'build/docs/foundations/agentic-robotics/from-vla-to-rua.html',
  'build/docs/foundations/agentic-robotics/rua-runtime-and-safety.html',
  'build/docs/foundations/agentic-robotics/building-and-evolving-agents.html',
  'build/docs/foundations/agentic-robotics/ros2-mcp-and-skill-servers.html',
  'build/docs/foundations/agentic-robotics/multi-robot-rua-orchestration.html',
  'build/docs/foundations/agentic-robotics/constraint-and-code-as-policies.html',
  'build/docs/foundations/agentic-robotics/realtime-rua-harnesses-and-benchmarks.html',
  'build/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails.html',
  'build/docs/foundations/agentic-robotics/failure-reasoning-and-uncertainty-alignment.html',
  'build/docs/foundations/perception/sensor-calibration-sim2real.html',
  'build/docs/foundations/perception/odo-timestamps-state-estimation.html',
  'build/docs/foundations/perception/sensor-projection.html',
  'build/docs/foundations/perception/online-calibration-diagnosis.html',
  'build/docs/foundations/perception/tactile-and-dexterous-manipulation.html',
  'build/docs/foundations/perception/tactile-simulation-and-skins.html',
  'build/docs/practices/robot-arm/rua-mcp-sandbox.html',
  'build/docs/practices/robot-arm/rekep-constraint-sandbox.html',
  'build/docs/practices/robot-arm/safety-envelope-sandbox.html',
  'build/docs/practices/robot-arm/cbf-safety-filter-sandbox.html',
  'build/docs/practices/robot-arm/async-rua-latency-sandbox.html',
  'build/docs/practices/robot-arm/conformal-abstention-sandbox.html',
  'build/docs/practices/robot-arm/bimanual-impedance-sandbox.html',
  'build/docs/practices/robot-arm/mujoco-arm-pick-place.html',
  'build/docs/practices/robot-arm/ddpg-mujoco/invertedpendulum-v5.html',
  'build/docs/practices/robot-arm/ddpg-mujoco/reacher-v5.html',
  'build/docs/practices/robot-arm/ddpg-mujoco/pusher-v5.html',
  'build/docs/practices/robot-arm/imitation-learning/placeholder.html',
  'build/docs/practices/robot-arm/imitation-learning/automated-data-and-behavior1k.html',
  'build/docs/practices/robot-arm/ros2-arm-control/placeholder.html',
  'build/docs/practices/robot-arm/data-collection/lerobot-course.html',
  'build/docs/practices/robot-arm/data-collection/so101-lerobot-real.html',
  'build/docs/practices/quadruped/sim2real-guide/placeholder.html',
  'build/docs/practices/quadruped/sim2real-guide/sysid-sandbox.html',
  'build/docs/practices/quadruped/sim2sim/placeholder.html',
  'build/docs/practices/mobile-manipulation/placeholder.html',
  'build/docs/practices/mobile-manipulation/navigation-basics/placeholder.html',
  'build/docs/practices/mobile-manipulation/navigation-basics/mpc-sandbox.html',
  'build/docs/practices/mobile-manipulation/vision-language-nav/placeholder.html',
  'build/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox.html',
  'build/docs/practices/mobile-manipulation/vision-language-nav/vln-foundation-models.html',
  'build/docs/practices/mobile-manipulation/sensor-sync-calib-sandbox.html',
  'build/docs/practices/humanoid/task-planning-demo/placeholder.html',
  'build/docs/practices/mobile-manipulation/mobile-manip-demo/placeholder.html',
  'build/docs/practices/mobile-manipulation/mobile-manip-demo/whole-body-ik-sandbox.html',
  'build/docs/foundations/intro.html',
  'build/docs/foundations/hardware/placeholder.html',
  'build/docs/foundations/hardware/actuators-teleop-and-bus-architecture.html',
  'build/docs/foundations/hardware/physical-safety-and-fault-trees.html',
  'build/docs/foundations/hardware/open-source-hardware-ecosystem.html',
  'build/docs/foundations/perception/placeholder.html',
  'build/docs/foundations/rl-for-robotics/mdp.html',
  'build/docs/foundations/rl-for-robotics/dynamic-programming.html',
  'build/docs/foundations/rl-for-robotics/monte-carlo.html',
  'build/docs/foundations/rl-for-robotics/temporal-difference.html',
  'build/docs/foundations/rl-for-robotics/dqn.html',
  'build/docs/foundations/rl-for-robotics/policy-gradient.html',
  'build/docs/foundations/rl-for-robotics/actor-critic.html',
  'build/docs/foundations/rl-for-robotics/ddpg-td3.html',
  'build/docs/foundations/rl-for-robotics/imitation-learning.html',
  'build/docs/foundations/rl-for-robotics/hil-serl-and-online-robot-rl.html',
  'build/docs/foundations/vla/rt2_semantic_transfer.html',
  'build/docs/foundations/vla/openx_data_scaling.html',
  'build/docs/foundations/vla/openvla_engineering.html',
  'build/docs/foundations/vla/act_action_chunking.html',
  'build/docs/foundations/world-model/dreamerv3-reacher.html',
  'build/docs/foundations/world-model/cardreamer-right-turn.html',
  'build/docs/foundations/world-model/video-world-models-and-real2sim.html',
  'build/docs/foundations/world-model/world-model-eval-and-physics.html',
  'build/docs/foundations/world-model/world-action-models-and-vjepa2.html',
  'build/docs/foundations/world-model/world-models-as-rl-simulators.html',
  'build/docs/foundations/world-model/gaussian-splatting-sim2real-and-scene-graphs.html',
  'build/docs/practices/humanoid/placeholder.html',
  'build/docs/practices/humanoid/balance-control/placeholder.html',
  'build/docs/practices/humanoid/balance-control/lipm-sandbox.html',
  'build/docs/practices/humanoid/flamingo-isaaclab/intro.html',
  'build/docs/practices/humanoid/flamingo-isaaclab/robot-and-env.html',
  'build/docs/practices/humanoid/flamingo-isaaclab/reward-and-ppo.html',
  'build/docs/practices/humanoid/flamingo-isaaclab/cat-constrained-rl.html',
  'build/docs/practices/humanoid/flamingo-isaaclab/onnx-and-sim2sim.html',
  'build/docs/practices/humanoid/flamingo-isaaclab/robustness-eval.html',
  'build/docs/practices/humanoid/flamingo-isaaclab/delivery-and-interview.html',
  'build/docs/practices/humanoid/microduck-rl.html',
  'build/docs/practices/humanoid/microduck-rl/wall-curriculum.html',
  'build/docs/practices/humanoid/microduck-rl/experiment-notes.html',
  'build/docs/practices/humanoid/motion-tracking/placeholder.html',
  'build/docs/practices/humanoid/motion-tracking/wbc-foundation-models.html',
  'build/docs/practices/humanoid/motion-tracking/whole-body-teleop-and-hoi.html',
  'build/docs/practices/humanoid/motion-tracking/agile-parkour-and-compliance.html',
  'build/docs/practices/humanoid/unitree-g1.html',
  'build/docs/practices/humanoid/unitree-g1/reward-and-training.html',
  'build/docs/practices/humanoid/unitree-g1/sim2sim-and-web.html',
  'build/docs/practices/humanoid/unitree-g1/whole-body-extensions.html',
  'build/docs/practices/quadruped/cs123/intro.html',
  'build/docs/practices/quadruped/cs123/pid-control.html',
  'build/docs/practices/quadruped/cs123/forward-kinematics.html',
  'build/docs/practices/quadruped/cs123/inverse-kinematics.html',
  'build/docs/practices/quadruped/cs123/quadruped-mjcf.html',
  'build/docs/practices/quadruped/cs123/gait-control.html',
  'build/docs/practices/quadruped/cs123/rl-gait.html',
  'build/docs/practices/quadruped/cs123/llm-control.html',
  'build/docs/practices/quadruped/cs123/perception.html',
  'build/docs/practices/quadruped/petoi-at-family.html',
  'build/docs/practices/quadruped/petoi-at-family/scout.html',
  'build/docs/practices/quadruped/quaddle-mujoco/optimization.html',
  'build/docs/practices/robot-arm/placeholder.html',
  'build/docs/practices/vla/act.html',
  'build/docs/practices/vla/recap.html',
  // Intentionally excluded while keeping !hasHan() strict:
  // - build/docs/foundations/rl-for-robotics/ppo.html: EN L161/L163 quote original Chinese figure labels for errata cross-reference.
  // - build/docs/foundations/rl-for-robotics/sac.html: EN/IT L194 quote the original Chinese pseudocode line for errata cross-reference.
];
assert(translatedPages.length > 2, 'Missing introduction pages');
for (const locale of locales) {
  for (const hub of ['practices', 'foundations']) {
    const hubPage = parse(`build/${prefix(locale)}${hub}.html`);
    const hubMain = hubPage.querySelector(`[data-learning-hub="${hub}"]`);
    assert(hubMain?.querySelector('h1'), `${locale}: missing ${hub} hub content`);
    const hubNav = hubPage.querySelector('nav.navbar');
    const navHrefs = attributes(hubNav, 'a[href]', 'href');
    assert(navHrefs.includes(`${baseUrl}${prefix(locale)}${hub}`), `${locale}: missing ${hub} navbar link`);
    assert(!hubNav.querySelector('.navbar-mega'), `${locale}: old dropdown still rendered`);
    for (const alternate of locales) assert(navHrefs.includes(`${baseUrl}${prefix(alternate)}${hub}`), `${locale}: missing ${hub} language switch to ${alternate}`);
    if (locale !== defaultLocale) assert(!hasHan(hubMain.textContent), `${locale}: ${hub} hub contains Chinese text`);
    const originalHub = parse(`build/${hub}.html`).querySelector('[data-learning-hub]');
    assert.deepEqual(anchors(hubMain), anchors(originalHub), `${locale}: ${hub} section anchors differ`);
    for (const href of attributes(hubMain, 'a[href]', 'href')) {
      if (href.startsWith('#')) {
        assert(hubMain.querySelector(`[id="${href.slice(1)}"]`), `${locale}: missing hub anchor ${href}`);
      } else if (href.startsWith(baseUrl)) {
        assert(href.startsWith(`${baseUrl}${prefix(locale)}`), `${locale}: hub link loses locale: ${href}`);
        const route = href.slice(baseUrl.length).split('#')[0].replace(/\/$/, '');
        assert(fs.existsSync(path.join(root, 'build', `${route}.html`)) || fs.existsSync(path.join(root, 'build', route, 'index.html')), `${locale}: missing hub destination ${href}`);
      }
    }
  }
  const simulation = parse(`build/${prefix(locale)}simulation.html`);
  const simulationMain = simulation.querySelector('main');
  assert(simulationMain?.querySelector('h1'), `${locale}: missing simulation page`);
  if (locale !== defaultLocale) assert(!hasHan(simulationMain.textContent), `${locale}: simulation UI contains Chinese text`);
  assert(attributes(simulation.querySelector('nav.navbar'), 'a[href]', 'href').includes(`${baseUrl}${prefix(locale)}simulation`), `${locale}: missing simulation navigation`);
  for (const alternate of locales) assert(attributes(simulation.querySelector('nav.navbar'), 'a[href]', 'href').includes(`${baseUrl}${prefix(alternate)}simulation`), `${locale}: missing simulation language switch to ${alternate}`);
  const labsPage = parse(`build/${prefix(locale)}labs.html`);
  const labsMain = labsPage.querySelector('[data-labs-arcade]');
  assert(labsMain?.querySelector('h1'), `${locale}: missing labs page content`);
  const labsNav = labsPage.querySelector('nav.navbar');
  const labsNavHrefs = attributes(labsNav, 'a[href]', 'href');
  assert(labsNavHrefs.includes(`${baseUrl}${prefix(locale)}labs`), `${locale}: missing labs navbar link`);
  for (const alternate of locales) assert(labsNavHrefs.includes(`${baseUrl}${prefix(alternate)}labs`), `${locale}: missing labs language switch to ${alternate}`);
  if (locale !== defaultLocale) assert(!hasHan(labsMain.textContent), `${locale}: labs page contains Chinese text`);
  const originalLabs = parse('build/labs.html').querySelector('[data-labs-arcade]');
  assert.deepEqual(anchors(labsMain), anchors(originalLabs), `${locale}: labs section anchors differ`);
  for (const href of attributes(labsMain, 'a[href]', 'href')) {
    if (href.startsWith('#')) {
      assert(labsMain.querySelector(`[id="${href.slice(1)}"]`), `${locale}: missing labs anchor ${href}`);
    } else if (href.startsWith(baseUrl)) {
      assert(href.startsWith(`${baseUrl}${prefix(locale)}`), `${locale}: labs link loses locale: ${href}`);
      const route = href.slice(baseUrl.length).split('#')[0].replace(/\/$/, '');
      assert(fs.existsSync(path.join(root, 'build', `${route}.html`)) || fs.existsSync(path.join(root, 'build', route, 'index.html')), `${locale}: missing labs destination ${href}`);
    }
  }
  const page = parse(`build/${prefix(locale)}index.html`);
  const main = page.querySelector('main');
  assert.equal(page.documentElement.lang, locale, `${locale}: wrong page language`);
  assert(main, `${locale}: homepage must render on the server`);
  assert.deepEqual(anchors(main), anchors(chineseMain), `${locale}: homepage section anchors differ`);
  for (const alternate of locales) {
    assert(attributes(page.querySelector('nav.navbar'), 'a[href]', 'href').includes(`${baseUrl}${prefix(alternate)}`), `${locale}: missing ${alternate} language link`);
  }
  const label = locale === defaultLocale ? '新手入门' : catalogs[locale]['新手入门'].message;
  const beginner = elements(main, 'a').find(link => link.textContent === label);
  assert(beginner, `${locale}: missing beginner entry`);
  assert.equal(beginner.getAttribute('href'), `${baseUrl}${prefix(locale)}docs/introduction/intro`);
  if (locale === defaultLocale) continue;
  assert(!hasHan(main.textContent), `${locale}: homepage contains Chinese text`);
  const notice = main.querySelector('[data-translation-notice="overview"]');
  assert(notice, `${locale}: missing translation scope notice`);
  assert.equal(notice.lang, locale);
  const scopeMessage = catalogs[locale]['translationNotice.overview'].message.replace(/\{(\w+)\}/g,
    (_, key) => key === 'readme' ? 'README' : catalogs[locale][`translationNotice.${key}`].message);
  assert.equal(notice.textContent, scopeMessage, `${locale}: incomplete scope notice`);

  for (const file of docs) {
    const alternate = file.replace('build/', `build/${locale}/`);
    assert(fs.existsSync(path.join(root, alternate)), `${locale}: missing tutorial route ${alternate}`);
  }
  const fallbackPath = 'docs/foundations/communication/can-mcu';
  const fallback = parse(`build/${locale}/${fallbackPath}.html`);
  const fallbackNotice = fallback.querySelector('[data-translation-notice="fallback"]');
  assert(fallbackNotice, `${locale}: missing fallback notice`);
  assert.equal(fallbackNotice.lang, locale);
  assert(!hasHan(fallbackNotice.textContent), `${locale}: fallback notice must use the chosen language`);
  assert(fallback.querySelector('[data-markdown-content] > div[lang="zh-Hans"]'), `${locale}: Chinese content needs its actual language for screen readers`);
  const original = elements(fallbackNotice, 'a').find(link => link.textContent === catalogs[locale]['translationNotice.original'].message);
  assert(original, `${locale}: missing original-language link`);
  assert.equal(original.getAttribute('href'), `${baseUrl}${fallbackPath}`);

  for (const file of translatedPages) {
    const source = parse(file);
    const target = parse(file.replace('build/', `build/${locale}/`));
    // Other entries in the learning-map sidebar can still be Chinese-only.
    const content = target.querySelector('[data-markdown-content]');
    assert(content, `${locale}/${file}: missing translated reading surface`);
    assert(!content.querySelector('[data-translation-notice="fallback"]'), `${locale}/${file}: translated page falls back to Chinese`);
    assert(!hasHan(content.textContent), `${locale}/${file}: translated page contains Chinese text`);
    assert.deepEqual(sectionAnchors(content), sectionAnchors(source.querySelector('[data-markdown-content]')), `${locale}/${file}: section anchors differ`);
    for (const href of attributes(content, 'a[href]', 'href')) {
      const isSharedAsset = href.startsWith(`${baseUrl}assets/images/`) || href.startsWith(`${baseUrl}assets/medias/`);
      if (href.startsWith(baseUrl) && !isSharedAsset) assert(href.startsWith(`${baseUrl}${locale}/`), `${locale}/${file}: link loses locale: ${href}`);
    }
    const sourcePath = new URL(source.querySelector('link[rel="canonical"]').href).pathname;
    for (const alternate of locales) {
      const expected = `${baseUrl}${prefix(alternate)}${sourcePath.slice(baseUrl.length)}`;
      assert(attributes(target.querySelector('nav.navbar'), 'a[href]', 'href').includes(expected), `${locale}/${file}: missing language switch to ${alternate}`);
    }
  }
  for (const href of attributes(main, 'a[href]', 'href')) {
    if (href.startsWith(baseUrl)) assert(href.startsWith(`${baseUrl}${locale}/`), `${locale}: homepage link loses locale: ${href}`);
  }
}
console.log(`i18n checks passed: ${locales.length} locales, ${checked} UI messages per translated locale, ${translatedPages.length} translated pages per locale, matching anchors and language links, and ${docs.length} tutorial routes per locale.`);
