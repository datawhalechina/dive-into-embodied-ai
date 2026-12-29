const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const rootDir = path.resolve(__dirname, '..');
const docsRoot = path.join(rootDir, 'docs');

// Match Docusaurus DefaultNumberPrefixParser (@docusaurus/plugin-content-docs/lib/numberPrefix.js).
const IGNORED_NUMBER_PREFIX_RE = /^\d+[-_.]\d+/;
const NUMBER_PREFIX_RE = /^\d+\s*[-_.]+\s*([^-_.\s].*)$/;
const FRONTMATTER_BLOCK_RE = /^\uFEFF?---[ \t]*\r?\n((?:[\s\S]*?\r?\n)??)---[ \t]*(?:\r?\n|$)/;

function toPosixPath(filePath) {
  return filePath.split(path.sep).join('/');
}

function isExcludedDocSegment(name) {
  return name.startsWith('_');
}

function parseYamlScalar(rawValue) {
  const trimmed = rawValue.trim();
  if (!trimmed || trimmed.startsWith('#')) {
    return undefined;
  }
  const doubleQuoted = /^"((?:[^"\\]|\\.)*)"(?:\s+#.*|\s*)?$/.exec(trimmed);
  if (doubleQuoted) {
    try {
      return JSON.parse(`"${doubleQuoted[1]}"`);
    } catch {
      return doubleQuoted[1].replace(/\\(["\\])/g, '$1');
    }
  }
  const singleQuoted = /^'((?:[^']|'')*)'(?:\s+#.*|\s*)?$/.exec(trimmed);
  if (singleQuoted) {
    return singleQuoted[1].replace(/''/g, "'");
  }
  const unquoted = trimmed.replace(/\s+#.*$/, '').trim();
  if (!unquoted || unquoted === 'null' || unquoted === '~') {
    return undefined;
  }
  return unquoted;
}

function parseFrontMatter(source) {
  const match = FRONTMATTER_BLOCK_RE.exec(source);
  if (!match) {
    return {};
  }
  const frontMatter = {};
  for (const line of match[1].split(/\r?\n/)) {
    const fieldMatch = /^(id|parse_number_prefixes|displayed_sidebar)[ \t]*:[ \t]*(.*)$/.exec(line);
    if (!fieldMatch) {
      continue;
    }
    const [, key, rawValue] = fieldMatch;
    const parsed = parseYamlScalar(rawValue);
    if (parsed === undefined) {
      continue;
    }
    if (key === 'parse_number_prefixes') {
      const normalized = parsed.toLowerCase();
      if (normalized === 'true') {
        frontMatter.parse_number_prefixes = true;
      } else if (normalized === 'false') {
        frontMatter.parse_number_prefixes = false;
      } else {
        assert.fail(`Invalid parse_number_prefixes frontmatter value: ${rawValue.trim()}`);
      }
    } else {
      frontMatter[key] = parsed;
    }
  }
  return frontMatter;
}

function stripNumberPrefix(segment) {
  if (IGNORED_NUMBER_PREFIX_RE.test(segment)) {
    return segment;
  }
  const match = NUMBER_PREFIX_RE.exec(segment);
  return match ? match[1] : segment;
}

function stripPathNumberPrefixes(dirPath) {
  return dirPath
    .split('/')
    .map((segment) => stripNumberPrefix(segment))
    .join('/');
}

function resolveDocId(docPath, docsDir = docsRoot, sourceOverride) {
  const source = sourceOverride ?? fs.readFileSync(docPath, 'utf8');
  const frontMatter = parseFrontMatter(source);
  const parseNumberPrefixes = frontMatter.parse_number_prefixes ?? true;

  const relPath = toPosixPath(path.relative(docsDir, docPath));
  assert.ok(
    relPath && relPath !== '..' && !relPath.startsWith('../') && !path.isAbsolute(relPath),
    `Document path ${docPath} must be inside ${docsDir}`,
  );

  const rawDirName = path.posix.dirname(relPath);
  const ext = path.posix.extname(relPath);
  const rawBaseName = path.posix.basename(relPath, ext);
  const unprefixedFileName = parseNumberPrefixes
    ? stripNumberPrefix(rawBaseName)
    : rawBaseName;
  const baseId = frontMatter.id !== undefined ? frontMatter.id : unprefixedFileName;

  assert.ok(
    baseId.length > 0 && !baseId.includes('/'),
    `Document id "${baseId}" in ${relPath} must be non-empty and cannot include "/"`,
  );

  const dirPrefix =
    rawDirName === '.'
      ? ''
      : parseNumberPrefixes
        ? stripPathNumberPrefixes(rawDirName)
        : rawDirName;

  return [dirPrefix, baseId].filter(Boolean).join('/');
}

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

function listDocs(dir) {
  return fs
    .readdirSync(dir, {withFileTypes: true})
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .flatMap((entry) => {
      if (isExcludedDocSegment(entry.name)) {
        return [];
      }
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        return listDocs(fullPath);
      }
      if (/\.mdx?$/i.test(entry.name)) {
        return [fullPath];
      }
      return [];
    });
}

function resolveAutogeneratedDir(dirName, docsDir = docsRoot) {
  assert.ok(
    typeof dirName === 'string' && dirName.trim().length > 0 && dirName.trim() === dirName,
    `autogenerated dirName must be a non-empty string without surrounding whitespace (got ${JSON.stringify(dirName)})`,
  );
  assert.ok(
    !dirName.startsWith('/') &&
      !path.isAbsolute(dirName) &&
      !dirName.includes('\\') &&
      !/^[A-Za-z]:/.test(dirName),
    `autogenerated dirName "${dirName}" must be a relative POSIX path under docs/`,
  );

  const resolvedDocsDir = path.resolve(docsDir);
  const resolvedDir = path.resolve(resolvedDocsDir, dirName);
  const relPath = toPosixPath(path.relative(resolvedDocsDir, resolvedDir));

  assert.ok(
    relPath !== '..' && !relPath.startsWith('../') && !path.isAbsolute(relPath),
    `autogenerated dirName "${dirName}" must stay inside docs/`,
  );
  assert.ok(
    fs.existsSync(resolvedDir),
    `autogenerated dirName "${dirName}" does not exist under docs/`,
  );
  assert.ok(
    fs.statSync(resolvedDir).isDirectory(),
    `autogenerated dirName "${dirName}" must resolve to a directory under docs/`,
  );

  const normalizedDirName = relPath === '' ? '.' : relPath;
  return {resolvedDir, normalizedDirName};
}

function collectSidebarEntries(items, docsDir = docsRoot, result = {refs: [], autogeneratedDirs: []}) {
  assert.ok(Array.isArray(items), 'Sidebar items must be an array');
  for (const item of items) {
    if (typeof item === 'string') {
      result.refs.push(item);
      continue;
    }
    if (!item || typeof item !== 'object') {
      continue;
    }
    if (item.type === 'autogenerated') {
      const {resolvedDir, normalizedDirName} = resolveAutogeneratedDir(item.dirName, docsDir);
      result.autogeneratedDirs.push(normalizedDirName);
      const hasExcludedDirSegment =
        normalizedDirName !== '.' &&
        normalizedDirName.split('/').some((segment) => isExcludedDocSegment(segment));
      const docPaths = hasExcludedDirSegment ? [] : listDocs(resolvedDir);
      assert.ok(
        docPaths.length > 0,
        `autogenerated dirName "${item.dirName}" did not match any docs under docs/`,
      );
      for (const docPath of docPaths) {
        result.refs.push(resolveDocId(docPath, docsDir));
      }
      continue;
    }
    if ((item.type === 'doc' || item.type === 'ref') && item.id) {
      result.refs.push(item.id);
    }
    if (item.type === 'link' && item.href) {
      result.refs.push(item.href);
    }
    if (item.link?.type === 'doc' && item.link.id) {
      result.refs.push(item.link.id);
    }
    if (Array.isArray(item.items)) {
      collectSidebarEntries(item.items, docsDir, result);
    }
  }
  return result;
}

function collectSidebarRefs(items, docsDir = docsRoot) {
  return collectSidebarEntries(items, docsDir).refs;
}

function assertDisplayedSidebar(docPath, sidebarId, sourceOverride) {
  const source = sourceOverride ?? fs.readFileSync(docPath, 'utf8');
  const frontMatter = parseFrontMatter(source);
  assert.equal(
    frontMatter.displayed_sidebar,
    sidebarId,
    `${path.relative(rootDir, docPath)} must render with ${sidebarId}`,
  );
}

function assertSidebarCase(sidebars, sidebarCase, docsDir = docsRoot) {
  const sidebar = sidebars[sidebarCase.sidebarId];
  assert.ok(Array.isArray(sidebar), `${sidebarCase.sidebarId} should exist`);

  const expectedDocDir = path.resolve(rootDir, sidebarCase.docDir);
  const expectedDirPrefix = toPosixPath(path.relative(docsDir, expectedDocDir));
  assert.ok(
    expectedDirPrefix &&
      expectedDirPrefix !== '..' &&
      !expectedDirPrefix.startsWith('../') &&
      !path.isAbsolute(expectedDirPrefix),
    `${sidebarCase.sidebarId} docDir "${sidebarCase.docDir}" must stay inside docs/`,
  );

  const {refs, autogeneratedDirs} = collectSidebarEntries(sidebar, docsDir);
  assert.ok(
    refs.includes(sidebarCase.entryRef),
    `${sidebarCase.sidebarId} should link to ${sidebarCase.entryRef}`,
  );
  for (const dirName of autogeneratedDirs) {
    assert.ok(
      dirName === expectedDirPrefix || dirName.startsWith(`${expectedDirPrefix}/`),
      `${sidebarCase.sidebarId} autogenerated dirName "${dirName}" must stay within "${expectedDirPrefix}"`,
    );
  }
  for (const forbiddenRef of sidebarCase.forbiddenRefs) {
    assert.ok(
      refs.every((ref) => !ref.includes(forbiddenRef)),
      `${sidebarCase.sidebarId} must not include ${forbiddenRef}: ${refs.join(', ')}`,
    );
    assert.ok(
      autogeneratedDirs.every((dirName) => !dirName.includes(forbiddenRef)),
      `${sidebarCase.sidebarId} autogenerated dirs must not include ${forbiddenRef}: ${autogeneratedDirs.join(', ')}`,
    );
  }
  const docPaths = listDocs(expectedDocDir);
  assert.ok(docPaths.length > 0, `${sidebarCase.docDir} should contain at least one doc`);
  for (const docPath of docPaths) {
    assertDisplayedSidebar(docPath, sidebarCase.sidebarId);
  }
}

function runSelfChecks() {
  // Doc ID resolution edge cases (numeric prefixes, multi-part prefixes, .mdx, frontmatter overrides).
  assert.equal(
    resolveDocId(
      path.join(docsRoot, 'foundations/robotics-and-ros2/0.intro.md'),
      docsRoot,
      '---\ntitle: ROS2\n---\n',
    ),
    'foundations/robotics-and-ros2/intro',
  );
  assert.equal(
    resolveDocId(
      path.join(docsRoot, 'foundations/simulation/1.intro.md'),
      docsRoot,
      '---\ntitle: Simulation\n---\n',
    ),
    'foundations/simulation/intro',
  );
  assert.equal(
    resolveDocId(
      path.join(docsRoot, 'foundations/robotics-and-ros2/10.moveit2_basics.md'),
      docsRoot,
      '---\ntitle: MoveIt2\n---\n',
    ),
    'foundations/robotics-and-ros2/moveit2_basics',
  );
  assert.equal(
    resolveDocId(
      path.join(docsRoot, 'foundations/simulation/3.1.mjcf-element.md'),
      docsRoot,
      '---\nslug: mjcf-element\n---\n',
    ),
    'foundations/simulation/3.1.mjcf-element',
  );
  assert.equal(
    resolveDocId(
      path.join(docsRoot, 'foundations/simulation/2026-01-notes.md'),
      docsRoot,
      '',
    ),
    'foundations/simulation/2026-01-notes',
  );
  assert.equal(
    resolveDocId(
      path.join(docsRoot, 'foundations/vla/vla-intro.md'),
      docsRoot,
      '---\ntitle: VLA\n---\n',
    ),
    'foundations/vla/vla-intro',
  );
  assert.equal(
    resolveDocId(
      path.join(docsRoot, 'foundations/simulation/4.gymnasium.mdx'),
      docsRoot,
      '---\ntitle: Gymnasium\n---\n',
    ),
    'foundations/simulation/gymnasium',
  );
  assert.equal(
    resolveDocId(
      path.join(docsRoot, 'foundations/01-group/0.intro.md'),
      docsRoot,
      '---\nid: "custom-intro" # explicit override\n---\n',
    ),
    'foundations/group/custom-intro',
  );
  assert.equal(
    resolveDocId(
      path.join(docsRoot, 'foundations/vla/1.chapter.md'),
      docsRoot,
      "---\nid: '01.keep-prefix'\n---\n",
    ),
    'foundations/vla/01.keep-prefix',
  );
  assert.equal(
    resolveDocId(
      path.join(docsRoot, 'foundations/01-group/0.intro.md'),
      docsRoot,
      '---\nparse_number_prefixes: false # preserve numeric prefixes\n---\n',
    ),
    'foundations/01-group/0.intro',
  );
  assert.throws(
    () =>
      resolveDocId(
        path.join(docsRoot, 'foundations/vla/vla-intro.md'),
        docsRoot,
        '---\nid: bad/slash\n---\n',
      ),
    /cannot include "\/"/,
  );

  // Partial exclusion and strict frontmatter displayed_sidebar parsing.
  assert.equal(isExcludedDocSegment('_partial.md'), true);
  assert.equal(isExcludedDocSegment('_partials'), true);
  assert.equal(isExcludedDocSegment('0.intro.md'), false);
  assertDisplayedSidebar(
    path.join(docsRoot, 'foundations/simulation/1.intro.md'),
    'foundationsSimulationSidebar',
    '---\ndisplayed_sidebar: "foundationsSimulationSidebar" # quoted\n---\n',
  );
  assert.throws(
    () =>
      assertDisplayedSidebar(
        path.join(docsRoot, 'foundations/simulation/1.intro.md'),
        'foundationsSimulationSidebar',
        '---\ntitle: Missing Sidebar\n---\n\ndisplayed_sidebar: foundationsSimulationSidebar\n',
      ),
    /must render with foundationsSimulationSidebar/,
  );
  assert.throws(
    () =>
      assertDisplayedSidebar(
        path.join(docsRoot, 'foundations/simulation/1.intro.md'),
        'foundationsSimulationSidebar',
        '---\n---\n\ndisplayed_sidebar: foundationsSimulationSidebar\n---\n',
      ),
    /must render with foundationsSimulationSidebar/,
  );

  // Synthetic sidebar isolation & autogenerated dirName validation checks.
  const syntheticCase = {
    sidebarId: 'foundationsRoboticsAndRos2Sidebar',
    docDir: 'docs/foundations/robotics-and-ros2',
    entryRef: 'foundations/robotics-and-ros2/intro',
    forbiddenRefs: ['foundations/simulation', 'foundations/rl-for-robotics', 'foundations/vla'],
  };

  assert.throws(
    () =>
      assertSidebarCase(
        {
          foundationsRoboticsAndRos2Sidebar: [{type: 'autogenerated', dirName: 'foundations'}],
        },
        syntheticCase,
      ),
    /must stay within "foundations\/robotics-and-ros2"/,
  );
  assert.throws(
    () =>
      assertSidebarCase(
        {
          foundationsRoboticsAndRos2Sidebar: [{type: 'autogenerated', dirName: '.'}],
        },
        syntheticCase,
      ),
    /must stay within "foundations\/robotics-and-ros2"/,
  );
  assert.throws(
    () =>
      assertSidebarCase(
        {
          foundationsRoboticsAndRos2Sidebar: [
            {type: 'autogenerated', dirName: 'foundations/simulation'},
          ],
        },
        syntheticCase,
      ),
    /should link to foundations\/robotics-and-ros2\/intro|must stay within|must not include/,
  );
  assert.throws(
    () =>
      assertSidebarCase(
        {
          foundationsRoboticsAndRos2Sidebar: [
            {type: 'autogenerated', dirName: 'foundations/robotics-and-ros2'},
            {type: 'autogenerated', dirName: 'foundations/vlm'},
          ],
        },
        syntheticCase,
      ),
    /must stay within "foundations\/robotics-and-ros2"/,
  );
  assert.throws(
    () =>
      assertSidebarCase(
        {
          foundationsRoboticsAndRos2Sidebar: [
            {type: 'autogenerated', dirName: 'foundations/nonexistent'},
          ],
        },
        syntheticCase,
      ),
    /does not exist/,
  );
  assert.throws(
    () =>
      assertSidebarCase(
        {
          foundationsRoboticsAndRos2Sidebar: [
            {type: 'autogenerated', dirName: 'foundations/robotics-and-ros2/figs'},
          ],
        },
        syntheticCase,
      ),
    /did not match any docs/,
  );
  assert.throws(
    () =>
      assertSidebarCase(
        {
          foundationsRoboticsAndRos2Sidebar: [{type: 'autogenerated', dirName: '../scripts'}],
        },
        syntheticCase,
      ),
    /must stay inside docs\//,
  );
  assert.throws(
    () =>
      assertSidebarCase(
        {
          foundationsRoboticsAndRos2Sidebar: [
            {type: 'autogenerated', dirName: '/foundations/robotics-and-ros2'},
          ],
        },
        syntheticCase,
      ),
    /must be a relative POSIX path/,
  );
  assert.throws(
    () =>
      assertSidebarCase(
        {
          foundationsRoboticsAndRos2Sidebar: [
            {type: 'autogenerated', dirName: 'foundations/robotics-and-ros2'},
            {type: 'link', label: 'Leak', href: '/docs/foundations/simulation/intro'},
          ],
        },
        syntheticCase,
      ),
    /must not include foundations\/simulation/,
  );
  assert.throws(
    () =>
      assertSidebarCase(
        {
          foundationsRoboticsAndRos2Sidebar: [
            {type: 'autogenerated', dirName: 'foundations/robotics-and-ros2'},
            {type: 'doc', id: 'foundations/vla/vla-intro'},
          ],
        },
        syntheticCase,
      ),
    /must not include foundations\/vla/,
  );
  assert.throws(
    () =>
      assertSidebarCase(
        {
          foundationsRoboticsAndRos2Sidebar: [
            {type: 'autogenerated', dirName: 'foundations/robotics-and-ros2'},
            {type: 'ref', id: 'foundations/rl-for-robotics/intro'},
          ],
        },
        syntheticCase,
      ),
    /must not include foundations\/rl-for-robotics/,
  );
}

runSelfChecks();

const sidebars = loadSidebars();

assert.ok(sidebars.foundationsOverviewSidebar, 'foundationsOverviewSidebar should exist');
assert.ok(
  collectSidebarRefs(sidebars.foundationsOverviewSidebar).includes('foundations/intro'),
  'foundationsOverviewSidebar should link to foundations/intro',
);

assertDisplayedSidebar(
  path.join(rootDir, 'docs/foundations/intro.md'),
  'foundationsOverviewSidebar',
);

// The introduction is a top-level section with its own sidebar.
assertSidebarCase(sidebars, {
  sidebarId: 'introductionSidebar',
  docDir: 'docs/introduction',
  entryRef: 'introduction/intro',
  forbiddenRefs: ['foundations/', 'practices/', 'tutorials/'],
});

const foundationsCases = [
  {
    sidebarId: 'foundationsControllersSidebar',
    docDir: 'docs/foundations/controllers',
    entryRef: 'foundations/controllers/intro',
    forbiddenRefs: [
      'foundations/robotics-and-ros2',
      'foundations/simulation',
      'foundations/rl-for-robotics',
      'foundations/vla',
      'foundations/agentic-robotics',
    ],
  },
  {
    sidebarId: 'foundationsRoboticsAndRos2Sidebar',
    docDir: 'docs/foundations/robotics-and-ros2',
    entryRef: 'foundations/robotics-and-ros2/intro',
    forbiddenRefs: [
      'foundations/simulation',
      'foundations/rl-for-robotics',
      'foundations/vla',
      'foundations/agentic-robotics',
    ],
  },
  {
    sidebarId: 'foundationsSimulationSidebar',
    docDir: 'docs/foundations/simulation',
    entryRef: 'foundations/simulation/intro',
    forbiddenRefs: [
      'foundations/robotics-and-ros2',
      'foundations/rl-for-robotics',
      'foundations/vla',
      'foundations/agentic-robotics',
    ],
  },
  {
    sidebarId: 'foundationsRlForRoboticsSidebar',
    docDir: 'docs/foundations/rl-for-robotics',
    entryRef: 'foundations/rl-for-robotics/intro',
    forbiddenRefs: [
      'foundations/robotics-and-ros2',
      'foundations/simulation',
      'foundations/vla',
      'foundations/agentic-robotics',
    ],
  },
  {
    sidebarId: 'foundationsVlmSidebar',
    docDir: 'docs/foundations/vlm',
    entryRef: 'foundations/vlm/intro',
    forbiddenRefs: [
      'foundations/robotics-and-ros2',
      'foundations/vla',
      'foundations/world-model',
      'foundations/agentic-robotics',
    ],
  },
  {
    sidebarId: 'foundationsVlaSidebar',
    docDir: 'docs/foundations/vla',
    entryRef: 'foundations/vla/vla-intro',
    forbiddenRefs: [
      'foundations/robotics-and-ros2',
      'foundations/vlm',
      'foundations/world-model',
      'foundations/agentic-robotics',
    ],
  },
  {
    sidebarId: 'foundationsWorldModelSidebar',
    docDir: 'docs/foundations/world-model',
    entryRef: 'foundations/world-model/intro',
    forbiddenRefs: [
      'foundations/robotics-and-ros2',
      'foundations/vlm',
      'foundations/vla',
      'foundations/agentic-robotics',
    ],
  },
  {
    sidebarId: 'foundationsAgenticRoboticsSidebar',
    docDir: 'docs/foundations/agentic-robotics',
    entryRef: 'foundations/agentic-robotics/intro',
    forbiddenRefs: [
      'foundations/robotics-and-ros2',
      'foundations/simulation',
      'foundations/rl-for-robotics',
      'foundations/vlm',
      'foundations/vla',
      'foundations/world-model',
    ],
  },
];

for (const sidebarCase of foundationsCases) {
  assertSidebarCase(sidebars, sidebarCase);
}

console.log('Introduction and foundation sidebars are isolated.');
