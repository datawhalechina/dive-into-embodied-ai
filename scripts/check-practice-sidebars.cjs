const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const rootDir = path.resolve(__dirname, '..');

function loadSidebars() {
  const sidebarsPath = path.join(rootDir, 'sidebars.ts');
  const source = fs.readFileSync(sidebarsPath, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText;
  const module = {exports: {}};
  const requireFromRoot = (specifier) => {
    if (specifier.startsWith('.')) {
      return require(path.join(path.dirname(sidebarsPath), specifier));
    }
    return require(specifier);
  };
  const fn = new Function('require', 'module', 'exports', compiled);
  fn(requireFromRoot, module, module.exports);
  return module.exports.default ?? module.exports;
}

function collectSidebarRefs(items, refs = []) {
  for (const item of items) {
    if (typeof item === 'string') {
      refs.push(item);
      continue;
    }
    if (!item || typeof item !== 'object') {
      continue;
    }
    if (item.type === 'doc' && item.id) {
      refs.push(item.id);
    }
    if (item.type === 'link' && item.href) {
      refs.push(item.href);
    }
    if (item.link?.type === 'doc' && item.link.id) {
      refs.push(item.link.id);
    }
    if (Array.isArray(item.items)) {
      collectSidebarRefs(item.items, refs);
    }
  }
  return refs;
}

function listDocs(dir) {
  return fs.readdirSync(dir, {withFileTypes: true}).flatMap((entry) => {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return listDocs(fullPath);
    }
    if (/\.mdx?$/.test(entry.name)) {
      return [fullPath];
    }
    return [];
  });
}

function assertDisplayedSidebar(docPath, sidebarId) {
  const source = fs.readFileSync(docPath, 'utf8');
  assert.match(
    source,
    new RegExp(`^displayed_sidebar:\\s*${sidebarId}\\s*$`, 'm'),
    `${path.relative(rootDir, docPath)} must render with ${sidebarId}`,
  );
}

const sidebars = loadSidebars();

assert.ok(sidebars.practicesOverviewSidebar, 'practicesOverviewSidebar should exist');
assert.ok(sidebars.practicesCs123CourseSidebar, 'practicesCs123CourseSidebar should exist');
assert.ok(sidebars.practicesQuaddleCourseSidebar, 'practicesQuaddleCourseSidebar should exist');
assert.ok(sidebars.practicesLerobotCourseSidebar, 'practicesLerobotCourseSidebar should exist');
assert.ok(sidebars.practicesSo101CourseSidebar, 'practicesSo101CourseSidebar should exist');
assert.ok(sidebars.practicesAmdSidebar, 'practicesAmdSidebar should exist');
assert.ok(
  sidebars.practicesMobileManipulationSidebar,
  'practicesMobileManipulationSidebar should exist',
);

const overviewCategories = sidebars.practicesOverviewSidebar.filter(
  (item) => item && typeof item === 'object' && item.type === 'category',
);
assert.deepEqual(
  overviewCategories.map((category) => category.label),
  ['AMD 专区', '仿真实战', '真机实战'],
  'Practice overview should use the three top-level project groups',
);

const cs123Refs = collectSidebarRefs(sidebars.practicesCs123CourseSidebar);
assert.ok(
  cs123Refs.includes('practices/quadruped/cs123/intro'),
  'CS123 course sidebar should link to its course overview',
);
assert.ok(
  cs123Refs.every((ref) => !ref.includes('practices/robot-arm')),
  `CS123 sidebar must not include robot-arm docs: ${cs123Refs.join(', ')}`,
);

const lerobotRefs = collectSidebarRefs(sidebars.practicesLerobotCourseSidebar);
assert.ok(
  lerobotRefs.includes('practices/robot-arm/data-collection/lerobot-course/index'),
  'LeRobot course sidebar should include its course document',
);
assert.ok(
  lerobotRefs.every((ref) => !ref.includes('practices/quadruped')),
  `LeRobot sidebar must not include quadruped docs: ${lerobotRefs.join(', ')}`,
);

const so101Refs = collectSidebarRefs(sidebars.practicesSo101CourseSidebar);
assert.deepEqual(
  so101Refs,
  ['/practices', 'practices/robot-arm/data-collection/so101-lerobot-real/index'],
  'SO-101 course sidebar should only include the projects back link and its own document',
);

const amdRefs = collectSidebarRefs(sidebars.practicesAmdSidebar);
assert.deepEqual(
  amdRefs,
  [
    '/practices',
    'practices/amd/intro',
    'practices/amd/aup-learning-cloud',
    'practices/amd/unitree-rl-mjx/index',
    'practices/amd/unitree-rl-mjx/environment-setup',
    'practices/amd/unitree-rl-mjx/training',
    'practices/amd/unitree-rl-mjx/sim2sim',
    'practices/amd/microduck-rl/index',
    'practices/amd/vla-act/index',
    'practices/amd/pupper-control/intro',
    'practices/amd/pupper-control/locomotion',
    'practices/amd/pupper-control/vla',
  ],
  'AMD sidebar should only include the projects back link, overview, cloud guide, Go2 MJX, MicroDuck, ACT tutorial, and Pupper project',
);

for (const docPath of listDocs(path.join(rootDir, 'docs/practices/quadruped/cs123'))) {
  assertDisplayedSidebar(docPath, 'practicesCs123CourseSidebar');
}

const familyDir = 'practices/quadruped/petoi-at-family';
const familyRefs = collectSidebarRefs(sidebars.practicesPetoiFamilySidebar);
assert.deepEqual(familyRefs, [
  '/docs/practices/quadruped/placeholder',
  familyDir + '/index',
  familyDir + '/scout',
]);
for (const docPath of listDocs(path.join(rootDir, 'docs', familyDir))) {
  assertDisplayedSidebar(docPath, 'practicesPetoiFamilySidebar');
}
const quadrupedRefs = collectSidebarRefs(sidebars.practicesQuadrupedSidebar);
assert.ok(quadrupedRefs.includes('/docs/practices/quadruped/petoi-at-family'));

const quaddleRefs = collectSidebarRefs(sidebars.practicesQuaddleCourseSidebar);
assert.ok(
  quaddleRefs.includes('practices/quadruped/quaddle-mujoco/index'),
  'Quaddle course sidebar should link to its course overview',
);
assert.ok(
  quaddleRefs.every((ref) => !ref.includes('practices/robot-arm')),
  `Quaddle sidebar must not include robot-arm docs: ${quaddleRefs.join(', ')}`,
);
for (const docPath of listDocs(path.join(rootDir, 'docs/practices/quadruped/quaddle-mujoco'))) {
  assertDisplayedSidebar(docPath, 'practicesQuaddleCourseSidebar');
}
for (const docPath of listDocs(path.join(rootDir, 'docs/practices/vla/quaddle'))) {
  assertDisplayedSidebar(docPath, 'practicesQuaddleCourseSidebar');
}

const flamingoRefs = collectSidebarRefs(sidebars.practicesFlamingoCourseSidebar);
assert.ok(
  flamingoRefs.includes('practices/humanoid/flamingo-isaaclab/intro'),
  'Flamingo course sidebar should link to its course overview',
);
for (const docPath of listDocs(path.join(rootDir, 'docs/practices/humanoid/flamingo-isaaclab'))) {
  assertDisplayedSidebar(docPath, 'practicesFlamingoCourseSidebar');
}

assertDisplayedSidebar(
  path.join(rootDir, 'docs/practices/robot-arm/data-collection/lerobot-course/index.md'),
  'practicesLerobotCourseSidebar',
);

assertDisplayedSidebar(
  path.join(rootDir, 'docs/practices/robot-arm/data-collection/so101-lerobot-real/index.md'),
  'practicesSo101CourseSidebar',
);

for (const docPath of listDocs(path.join(rootDir, 'docs/practices/amd'))) {
  assertDisplayedSidebar(docPath, 'practicesAmdSidebar');
}

const mobileManipDir = 'practices/mobile-manipulation';
const mobileManipRefs = collectSidebarRefs(sidebars.practicesMobileManipulationSidebar);
assert.ok(
  mobileManipRefs.includes('/practices'),
  'Mobile manipulation sidebar should include the projects back link',
);
assert.ok(
  mobileManipRefs.every(
    (ref) => ref === '/practices' || ref.startsWith(`${mobileManipDir}/`),
  ),
  `Mobile manipulation sidebar must not leak cross-domain refs: ${mobileManipRefs.join(', ')}`,
);
const mobileManipAutogen = [];
(function collectAutogenerated(items) {
  for (const item of items) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    if (item.type === 'autogenerated') {
      mobileManipAutogen.push(item.dirName);
    }
    if (Array.isArray(item.items)) {
      collectAutogenerated(item.items);
    }
  }
})(sidebars.practicesMobileManipulationSidebar);
assert.deepEqual(
  mobileManipAutogen,
  [mobileManipDir],
  'Mobile manipulation sidebar should autogenerate practices/mobile-manipulation without a trailing slash',
);
for (const dirName of mobileManipAutogen) {
  assert.ok(
    !dirName.endsWith('/'),
    `autogenerated dirName must not end with '/': ${dirName}`,
  );
  assert.ok(
    fs.existsSync(path.join(rootDir, 'docs', dirName)),
    `autogenerated dirName does not exist: docs/${dirName}`,
  );
}
const mobileManipDocs = listDocs(path.join(rootDir, 'docs', mobileManipDir));
assert.equal(
  mobileManipDocs.length,
  7,
  `Expected 7 docs in docs/${mobileManipDir}, found ${mobileManipDocs.length}`,
);
for (const docPath of mobileManipDocs) {
  assertDisplayedSidebar(docPath, 'practicesMobileManipulationSidebar');
}

console.log('Practice course sidebars are isolated.');
