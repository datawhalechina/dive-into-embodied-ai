import type {LabId} from '../LabsArcade/data';

export type SkillLayerIndex = 0 | 1 | 2 | 3 | 4;

export type SkillNodeId =
  | 'intro'
  | 'perception'
  | 'control'
  | 'simulation'
  | 'ros2'
  | 'rl'
  | 'vlm'
  | 'vla'
  | 'world-model'
  | 'rua'
  | 'quadruped'
  | 'robot-arm'
  | 'mobile-manipulation'
  | 'humanoid';

export type SkillPathId = 'beginner' | 'vla' | 'rua' | 'humanoid';

export type SkillNodeCategory =
  | 'decision'
  | 'control'
  | 'perception'
  | 'engineering'
  | 'quadruped'
  | 'robot-arm'
  | 'humanoid';

export type HubCardAnchor =
  | 'decision'
  | 'control'
  | 'perception'
  | 'engineering'
  | 'quadruped'
  | 'humanoid'
  | 'robot-arm'
  | 'amd';

export interface SkillChapterRef {
  /** Exact Docusaurus metadata.id verified against .docusaurus/docusaurus-plugin-content-docs/default/*.json. */
  id: string;
  /** Internal doc route without .md/.mdx extension or locale/baseUrl prefix. */
  to: string;
}

export interface SkillNodeMeta {
  id: SkillNodeId;
  code: string;
  layer: SkillLayerIndex;
  /** 0..3 logical column slot inside the 4-column desktop blueprint grid. */
  col: number;
  /** Column span (2 for centered hub nodes on layers 0 and 3). */
  colSpan?: number;
  category: SkillNodeCategory;
  /** Corresponding LearningHub section anchor on /foundations or /practices. */
  foundationsAnchor: HubCardAnchor;
  practicesAnchor: HubCardAnchor;
  accentLight: string;
  accentDark: string;
  chapters: readonly SkillChapterRef[];
  labs: readonly LabId[];
}

export interface SkillEdge {
  id: string;
  from: SkillNodeId;
  to: SkillNodeId;
  kind: 'primary' | 'cross' | 'intra';
}

export interface SkillPathMeta {
  id: SkillPathId;
  accentLight: string;
  accentDark: string;
  nodeIds: readonly SkillNodeId[];
}

export const SKILL_LAYERS: readonly SkillLayerIndex[] = [0, 1, 2, 3, 4];

export const SKILL_NODES: readonly SkillNodeMeta[] = [
  // Layer 0: Introduction & Roadmap
  {
    id: 'intro',
    code: 'L0',
    layer: 0,
    col: 1,
    colSpan: 2,
    category: 'engineering',
    foundationsAnchor: 'engineering',
    practicesAnchor: 'quadruped',
    accentLight: '#0057c2',
    accentDark: '#60b4ff',
    chapters: [
      {id: 'introduction/what-is-embodied-ai', to: '/docs/introduction/what-is-embodied-ai'},
      {id: 'overview/embodied-ai-roadmap', to: '/docs/overview/embodied-ai-roadmap'},
      {id: 'overview/embodied-debugging-playbook', to: '/docs/overview/embodied-debugging-playbook'},
      {id: 'foundations/intro', to: '/docs/foundations/intro'},
    ],
    labs: ['simulation-lab'],
  },
  // Layer 1: Four Core Engineering Foundations
  {
    id: 'perception',
    code: 'L1.1',
    layer: 1,
    col: 0,
    category: 'perception',
    foundationsAnchor: 'perception',
    practicesAnchor: 'robot-arm',
    accentLight: '#0e7490',
    accentDark: '#38bdf8',
    chapters: [
      {id: 'foundations/perception/placeholder', to: '/docs/foundations/perception/placeholder'},
      {
        id: 'foundations/perception/sensor-calibration-sim2real',
        to: '/docs/foundations/perception/sensor-calibration-sim2real',
      },
      {
        id: 'foundations/perception/odo-timestamps-state-estimation',
        to: '/docs/foundations/perception/odo-timestamps-state-estimation',
      },
      {
        id: 'foundations/perception/tactile-and-dexterous-manipulation',
        to: '/docs/foundations/perception/tactile-and-dexterous-manipulation',
      },
      {
        id: 'foundations/perception/tactile-simulation-and-skins',
        to: '/docs/foundations/perception/tactile-simulation-and-skins',
      },
    ],
    labs: ['sensor-calibration'],
  },
  {
    id: 'control',
    code: 'L1.2',
    layer: 1,
    col: 1,
    category: 'control',
    foundationsAnchor: 'control',
    practicesAnchor: 'quadruped',
    accentLight: '#1d4ed8',
    accentDark: '#60a5fa',
    chapters: [
      {id: 'foundations/controllers/intro', to: '/docs/foundations/controllers/intro'},
      {id: 'foundations/controllers/feedback-pid', to: '/docs/foundations/controllers/feedback-pid'},
      {id: 'foundations/controllers/mpc', to: '/docs/foundations/controllers/mpc'},
      {
        id: 'foundations/controllers/optimal-control-and-motion-gen-stack',
        to: '/docs/foundations/controllers/optimal-control-and-motion-gen-stack',
      },
    ],
    labs: ['cs123-pd', 'cs123-fk', 'cs123-ik', 'mpc-nav'],
  },
  {
    id: 'simulation',
    code: 'L1.3',
    layer: 1,
    col: 2,
    category: 'engineering',
    foundationsAnchor: 'engineering',
    practicesAnchor: 'quadruped',
    accentLight: '#0369a1',
    accentDark: '#7dd3fc',
    chapters: [
      {id: 'foundations/simulation/intro', to: '/docs/foundations/simulation/intro'},
      {id: 'foundations/simulation/mujoco', to: '/docs/foundations/simulation/mujoco'},
      {id: 'foundations/simulation/gymnasium', to: '/docs/foundations/simulation/gymnasium'},
      {
        id: 'foundations/simulation/newton-physics-and-nextgen-benchmarks',
        to: '/docs/foundations/simulation/newton-physics-and-nextgen-benchmarks',
      },
    ],
    labs: ['simulation-lab', 'cartpole-pyodide'],
  },
  {
    id: 'ros2',
    code: 'L1.4',
    layer: 1,
    col: 3,
    category: 'engineering',
    foundationsAnchor: 'engineering',
    practicesAnchor: 'robot-arm',
    accentLight: '#0f766e',
    accentDark: '#5eead4',
    chapters: [
      {id: 'foundations/robotics-and-ros2/intro', to: '/docs/foundations/robotics-and-ros2/intro'},
      {id: 'foundations/robotics-and-ros2/tf2', to: '/docs/foundations/robotics-and-ros2/tf2'},
      {id: 'foundations/robotics-and-ros2/moveit2_basics', to: '/docs/foundations/robotics-and-ros2/moveit2_basics'},
      {id: 'foundations/communication/can-mcu', to: '/docs/foundations/communication/can-mcu'},
    ],
    labs: ['sysid-actuator'],
  },
  // Layer 2: Learning & Foundation Models
  {
    id: 'rl',
    code: 'L2.1',
    layer: 2,
    col: 0,
    category: 'decision',
    foundationsAnchor: 'decision',
    practicesAnchor: 'quadruped',
    accentLight: '#92400e',
    accentDark: '#fbbf24',
    chapters: [
      {id: 'foundations/rl-for-robotics/intro', to: '/docs/foundations/rl-for-robotics/intro'},
      {id: 'foundations/rl-for-robotics/ppo', to: '/docs/foundations/rl-for-robotics/ppo'},
      {
        id: 'foundations/rl-for-robotics/imitation-learning',
        to: '/docs/foundations/rl-for-robotics/imitation-learning',
      },
      {
        id: 'foundations/rl-for-robotics/hil-serl-and-online-robot-rl',
        to: '/docs/foundations/rl-for-robotics/hil-serl-and-online-robot-rl',
      },
    ],
    labs: ['dqn-viz', 'cartpole-pyodide'],
  },
  {
    id: 'vlm',
    code: 'L2.2',
    layer: 2,
    col: 1,
    category: 'perception',
    foundationsAnchor: 'perception',
    practicesAnchor: 'robot-arm',
    accentLight: '#0e7490',
    accentDark: '#22d3ee',
    chapters: [
      {id: 'foundations/vlm/intro', to: '/docs/foundations/vlm/intro'},
      {
        id: 'foundations/vlm/vit_and_visual_representation',
        to: '/docs/foundations/vlm/vit_and_visual_representation',
      },
      {
        id: 'foundations/vlm/multimodal_fusion_and_vlm',
        to: '/docs/foundations/vlm/multimodal_fusion_and_vlm',
      },
      {id: 'foundations/vlm/vlm_to_vla', to: '/docs/foundations/vlm/vlm_to_vla'},
    ],
    labs: [],
  },
  {
    id: 'vla',
    code: 'L2.3',
    layer: 2,
    col: 2,
    category: 'decision',
    foundationsAnchor: 'decision',
    practicesAnchor: 'robot-arm',
    accentLight: '#6d28d9',
    accentDark: '#c4b5fd',
    chapters: [
      {id: 'foundations/vla/vla-intro', to: '/docs/foundations/vla/vla-intro'},
      {id: 'foundations/vla/pi0_foundation_model', to: '/docs/foundations/vla/pi0_foundation_model'},
      {id: 'foundations/vla/rtc_realtime_execution', to: '/docs/foundations/vla/rtc_realtime_execution'},
      {
        id: 'foundations/vla/edge-deployment-and-tri-rate-architecture',
        to: '/docs/foundations/vla/edge-deployment-and-tri-rate-architecture',
      },
      {
        id: 'foundations/vla/fast-flow-and-consistency-policies',
        to: '/docs/foundations/vla/fast-flow-and-consistency-policies',
      },
    ],
    labs: ['action-chunking', 'tri-rate-timeline'],
  },
  {
    id: 'world-model',
    code: 'L2.4',
    layer: 2,
    col: 3,
    category: 'decision',
    foundationsAnchor: 'decision',
    practicesAnchor: 'humanoid',
    accentLight: '#4338ca',
    accentDark: '#a5b4fc',
    chapters: [
      {id: 'foundations/world-model/intro', to: '/docs/foundations/world-model/intro'},
      {
        id: 'foundations/world-model/dreamerv3-reacher',
        to: '/docs/foundations/world-model/dreamerv3-reacher',
      },
      {
        id: 'foundations/world-model/world-action-models-and-vjepa2',
        to: '/docs/foundations/world-model/world-action-models-and-vjepa2',
      },
      {
        id: 'foundations/world-model/world-models-as-rl-simulators',
        to: '/docs/foundations/world-model/world-models-as-rl-simulators',
      },
      {
        id: 'foundations/world-model/gaussian-splatting-sim2real-and-scene-graphs',
        to: '/docs/foundations/world-model/gaussian-splatting-sim2real-and-scene-graphs',
      },
    ],
    labs: ['simulation-lab'],
  },
  // Layer 3: RUA & Agentic Orchestration
  {
    id: 'rua',
    code: 'L3',
    layer: 3,
    col: 1,
    colSpan: 2,
    category: 'decision',
    foundationsAnchor: 'decision',
    practicesAnchor: 'robot-arm',
    accentLight: '#c2410c',
    accentDark: '#fdba74',
    chapters: [
      {id: 'foundations/agentic-robotics/intro', to: '/docs/foundations/agentic-robotics/intro'},
      {
        id: 'foundations/agentic-robotics/rua-runtime-and-safety',
        to: '/docs/foundations/agentic-robotics/rua-runtime-and-safety',
      },
      {
        id: 'foundations/agentic-robotics/ros2-mcp-and-skill-servers',
        to: '/docs/foundations/agentic-robotics/ros2-mcp-and-skill-servers',
      },
      {
        id: 'foundations/agentic-robotics/safety-alignment-and-cbf-guardrails',
        to: '/docs/foundations/agentic-robotics/safety-alignment-and-cbf-guardrails',
      },
      {
        id: 'foundations/agentic-robotics/failure-reasoning-and-uncertainty-alignment',
        to: '/docs/foundations/agentic-robotics/failure-reasoning-and-uncertainty-alignment',
      },
    ],
    labs: ['rua-safety', 'cbf-safety-filter', 'safety-envelope', 'async-rua-latency', 'rekep-constraint'],
  },
  // Layer 4: Four End-to-End Robot Practices
  {
    id: 'quadruped',
    code: 'L4.1',
    layer: 4,
    col: 0,
    category: 'quadruped',
    foundationsAnchor: 'control',
    practicesAnchor: 'quadruped',
    accentLight: '#0369a1',
    accentDark: '#7dd3fc',
    chapters: [
      // 1.pid-control.mdx overrides frontmatter id to `pid-control`.
      {id: 'practices/quadruped/cs123/pid-control', to: '/docs/practices/quadruped/cs123/pid-control'},
      {id: 'practices/quadruped/quaddle-mujoco/index', to: '/docs/practices/quadruped/quaddle-mujoco'},
      {id: 'practices/amd/unitree-rl-mjx/index', to: '/docs/practices/amd/unitree-rl-mjx'},
      {
        id: 'practices/quadruped/sim2real-guide/sysid-sandbox',
        to: '/docs/practices/quadruped/sim2real-guide/sysid-sandbox',
      },
    ],
    labs: ['simulation-lab', 'sysid-actuator', 'cs123-pd', 'cs123-fk', 'cs123-ik'],
  },
  {
    id: 'robot-arm',
    code: 'L4.2',
    layer: 4,
    col: 1,
    category: 'robot-arm',
    foundationsAnchor: 'decision',
    practicesAnchor: 'robot-arm',
    accentLight: '#7c3aed',
    accentDark: '#c4b5fd',
    chapters: [
      {
        id: 'practices/robot-arm/mujoco-arm-pick-place/index',
        to: '/docs/practices/robot-arm/mujoco-arm-pick-place',
      },
      {id: 'practices/vla/act/index', to: '/docs/practices/vla/act'},
      {id: 'practices/robot-arm/rua-mcp-sandbox/index', to: '/docs/practices/robot-arm/rua-mcp-sandbox'},
      {
        id: 'practices/robot-arm/conformal-abstention-sandbox/index',
        to: '/docs/practices/robot-arm/conformal-abstention-sandbox',
      },
      {
        id: 'practices/robot-arm/data-collection/so101-lerobot-real/index',
        to: '/docs/practices/robot-arm/data-collection/so101-lerobot-real',
      },
    ],
    labs: ['rua-safety', 'bimanual-impedance', 'rekep-constraint', 'cbf-safety-filter', 'safety-envelope', 'async-rua-latency'],
  },
  {
    id: 'mobile-manipulation',
    code: 'L4.3',
    layer: 4,
    col: 2,
    category: 'engineering',
    foundationsAnchor: 'perception',
    practicesAnchor: 'amd',
    accentLight: '#0f766e',
    accentDark: '#5eead4',
    chapters: [
      {
        id: 'practices/mobile-manipulation/navigation-basics/mpc-sandbox',
        to: '/docs/practices/mobile-manipulation/navigation-basics/mpc-sandbox',
      },
      {
        id: 'practices/mobile-manipulation/vision-language-nav/vln-foundation-models',
        to: '/docs/practices/mobile-manipulation/vision-language-nav/vln-foundation-models',
      },
      {
        id: 'practices/mobile-manipulation/vision-language-nav/topo-sandbox',
        to: '/docs/practices/mobile-manipulation/vision-language-nav/topo-sandbox',
      },
      {
        id: 'practices/mobile-manipulation/mobile-manip-demo/whole-body-ik-sandbox',
        to: '/docs/practices/mobile-manipulation/mobile-manip-demo/whole-body-ik-sandbox',
      },
    ],
    labs: ['mpc-nav', 'vln-topo', 'whole-body-ik', 'sensor-calibration'],
  },
  {
    id: 'humanoid',
    code: 'L4.4',
    layer: 4,
    col: 3,
    category: 'humanoid',
    foundationsAnchor: 'control',
    practicesAnchor: 'humanoid',
    accentLight: '#be123c',
    accentDark: '#fda4af',
    chapters: [
      {id: 'practices/humanoid/unitree-g1/index', to: '/docs/practices/humanoid/unitree-g1'},
      {id: 'practices/humanoid/microduck-rl/index', to: '/docs/practices/humanoid/microduck-rl'},
      {
        id: 'practices/humanoid/balance-control/lipm-sandbox',
        to: '/docs/practices/humanoid/balance-control/lipm-sandbox',
      },
      {
        id: 'practices/humanoid/motion-tracking/wbc-foundation-models',
        to: '/docs/practices/humanoid/motion-tracking/wbc-foundation-models',
      },
      {
        id: 'practices/humanoid/motion-tracking/agile-parkour-and-compliance',
        to: '/docs/practices/humanoid/motion-tracking/agile-parkour-and-compliance',
      },
    ],
    labs: ['simulation-lab', 'lipm-balance', 'microduck-lesson'],
  },
];

export const SKILL_NODE_MAP: Readonly<Record<SkillNodeId, SkillNodeMeta>> = Object.fromEntries(
  SKILL_NODES.map(node => [node.id, node]),
) as Record<SkillNodeId, SkillNodeMeta>;

export const SKILL_EDGES: readonly SkillEdge[] = [
  // L0 -> L1
  {id: 'intro-perception', from: 'intro', to: 'perception', kind: 'primary'},
  {id: 'intro-control', from: 'intro', to: 'control', kind: 'primary'},
  {id: 'intro-simulation', from: 'intro', to: 'simulation', kind: 'primary'},
  {id: 'intro-ros2', from: 'intro', to: 'ros2', kind: 'primary'},
  // L1 -> L2
  {id: 'perception-vlm', from: 'perception', to: 'vlm', kind: 'primary'},
  {id: 'perception-world-model', from: 'perception', to: 'world-model', kind: 'primary'},
  {id: 'perception-vla', from: 'perception', to: 'vla', kind: 'primary'},
  {id: 'control-rl', from: 'control', to: 'rl', kind: 'primary'},
  {id: 'simulation-rl', from: 'simulation', to: 'rl', kind: 'primary'},
  {id: 'simulation-world-model', from: 'simulation', to: 'world-model', kind: 'primary'},
  {id: 'ros2-vla', from: 'ros2', to: 'vla', kind: 'primary'},
  // L2 intra-layer
  {id: 'vlm-vla', from: 'vlm', to: 'vla', kind: 'intra'},
  // L2 -> L3
  {id: 'rl-rua', from: 'rl', to: 'rua', kind: 'primary'},
  {id: 'vlm-rua', from: 'vlm', to: 'rua', kind: 'primary'},
  {id: 'vla-rua', from: 'vla', to: 'rua', kind: 'primary'},
  {id: 'world-model-rua', from: 'world-model', to: 'rua', kind: 'primary'},
  // L3 -> L4
  {id: 'rua-quadruped', from: 'rua', to: 'quadruped', kind: 'primary'},
  {id: 'rua-robot-arm', from: 'rua', to: 'robot-arm', kind: 'primary'},
  {id: 'rua-mobile-manipulation', from: 'rua', to: 'mobile-manipulation', kind: 'primary'},
  {id: 'rua-humanoid', from: 'rua', to: 'humanoid', kind: 'primary'},
  // L2 -> L4 direct robotics dependency shortcuts
  {id: 'rl-quadruped', from: 'rl', to: 'quadruped', kind: 'cross'},
  {id: 'rl-humanoid', from: 'rl', to: 'humanoid', kind: 'cross'},
  {id: 'vla-robot-arm', from: 'vla', to: 'robot-arm', kind: 'cross'},
  {id: 'vla-mobile-manipulation', from: 'vla', to: 'mobile-manipulation', kind: 'cross'},
  {id: 'world-model-humanoid', from: 'world-model', to: 'humanoid', kind: 'cross'},
];

export const SKILL_PATHS: readonly SkillPathMeta[] = [
  {
    id: 'beginner',
    accentLight: '#0057c2',
    accentDark: '#60b4ff',
    nodeIds: ['intro', 'control', 'simulation', 'rl', 'quadruped'],
  },
  {
    id: 'vla',
    accentLight: '#6d28d9',
    accentDark: '#c4b5fd',
    nodeIds: ['intro', 'perception', 'vlm', 'vla', 'robot-arm'],
  },
  {
    id: 'rua',
    accentLight: '#c2410c',
    accentDark: '#fdba74',
    nodeIds: ['intro', 'ros2', 'vla', 'rua', 'robot-arm', 'mobile-manipulation'],
  },
  {
    id: 'humanoid',
    accentLight: '#be123c',
    accentDark: '#fda4af',
    nodeIds: ['intro', 'control', 'simulation', 'rl', 'world-model', 'humanoid'],
  },
];

export const SKILL_PATH_MAP: Readonly<Record<SkillPathId, SkillPathMeta>> = Object.fromEntries(
  SKILL_PATHS.map(path => [path.id, path]),
) as Record<SkillPathId, SkillPathMeta>;

export const UNIQUE_SKILL_CHAPTER_IDS: readonly string[] = Array.from(
  new Set(SKILL_NODES.flatMap(node => node.chapters.map(chapter => chapter.id))),
);

export const UNIQUE_SKILL_LAB_IDS: readonly LabId[] = Array.from(
  new Set(SKILL_NODES.flatMap(node => node.labs)),
);

export function getDirectPrereqs(nodeId: SkillNodeId): SkillNodeId[] {
  return SKILL_EDGES.filter(edge => edge.to === nodeId).map(edge => edge.from);
}

export function getDirectNext(nodeId: SkillNodeId): SkillNodeId[] {
  return SKILL_EDGES.filter(edge => edge.from === nodeId).map(edge => edge.to);
}

export function getDependencyClosure(nodeId: SkillNodeId): {
  ancestors: Set<SkillNodeId>;
  descendants: Set<SkillNodeId>;
  edgeIds: Set<string>;
} {
  const ancestors = new Set<SkillNodeId>();
  const descendants = new Set<SkillNodeId>();
  const edgeIds = new Set<string>();

  const upStack: SkillNodeId[] = [nodeId];
  while (upStack.length > 0) {
    const current = upStack.pop()!;
    for (const edge of SKILL_EDGES) {
      if (edge.to === current) {
        edgeIds.add(edge.id);
        if (!ancestors.has(edge.from)) {
          ancestors.add(edge.from);
          upStack.push(edge.from);
        }
      }
    }
  }

  const downStack: SkillNodeId[] = [nodeId];
  while (downStack.length > 0) {
    const current = downStack.pop()!;
    for (const edge of SKILL_EDGES) {
      if (edge.from === current) {
        edgeIds.add(edge.id);
        if (!descendants.has(edge.to)) {
          descendants.add(edge.to);
          downStack.push(edge.to);
        }
      }
    }
  }

  return {ancestors, descendants, edgeIds};
}

export function getPathEdgeIds(pathId: SkillPathId): Set<string> {
  const nodeSet = new Set(SKILL_PATH_MAP[pathId].nodeIds);
  const edgeIds = new Set<string>();
  for (const edge of SKILL_EDGES) {
    if (nodeSet.has(edge.from) && nodeSet.has(edge.to)) {
      edgeIds.add(edge.id);
    }
  }
  return edgeIds;
}

export function computeNodeProgress(
  node: SkillNodeMeta,
  learnedChapters: ReadonlySet<string>,
  exploredLabs: ReadonlySet<LabId>,
): {
  doneChapters: number;
  totalChapters: number;
  doneLabs: number;
  totalLabs: number;
  pct: number;
} {
  const totalChapters = node.chapters.length;
  const doneChapters = node.chapters.reduce((sum, ch) => sum + (learnedChapters.has(ch.id) ? 1 : 0), 0);
  const totalLabs = node.labs.length;
  const doneLabs = node.labs.reduce((sum, labId) => sum + (exploredLabs.has(labId) ? 1 : 0), 0);
  const totalUnits = totalChapters + totalLabs;
  const doneUnits = doneChapters + doneLabs;
  const pct = totalUnits > 0 ? Math.round((doneUnits / totalUnits) * 100) : 0;
  return {doneChapters, totalChapters, doneLabs, totalLabs, pct};
}

export function computePathProgress(
  pathId: SkillPathId,
  learnedChapters: ReadonlySet<string>,
  exploredLabs: ReadonlySet<LabId>,
): {done: number; total: number; pct: number} {
  const chapterIds = new Set<string>();
  const labIds = new Set<LabId>();
  for (const nodeId of SKILL_PATH_MAP[pathId].nodeIds) {
    const node = SKILL_NODE_MAP[nodeId];
    for (const ch of node.chapters) chapterIds.add(ch.id);
    for (const labId of node.labs) labIds.add(labId);
  }
  let done = 0;
  for (const chId of chapterIds) {
    if (learnedChapters.has(chId)) done += 1;
  }
  for (const labId of labIds) {
    if (exploredLabs.has(labId)) done += 1;
  }
  const total = chapterIds.size + labIds.size;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return {done, total, pct};
}
