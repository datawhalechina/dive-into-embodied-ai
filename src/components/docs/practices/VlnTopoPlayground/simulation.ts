/**
 * Pure TypeScript, zero-dependency mirror of
 * codes/practices/mobile-manipulation/vln-topo-sandbox/{topo_map,planner,simulation}.py.
 *
 * Uses strict IEEE-754 half-to-even rounding and element-wise tuple tie-breaking
 * to match Python's heapq Dijkstra, frontier utility scorer, AntiLoopVerifier,
 * and all 5 scenarios × 3 strategies bit-for-bit when no manual obstacle overrides
 * are applied.
 */

export type StrategyId =
  | 'naive_no_penalty'
  | 'visit_penalty'
  | 'visit_penalty_no_guard';

export type ScenarioId =
  | 'nominal'
  | 'blocked_corridor_bypass'
  | 'blocked_no_bypass'
  | 'semantic_trap_antiloop'
  | 'dead_end_and_cycle_guard';

export type GuardStatus =
  | 'OK'
  | 'CYCLE_DETECTED'
  | 'VISIT_CAP_EXCEEDED'
  | 'NO_VALIDATED_BYPASS'
  | 'CYCLE_GUARD_STOP'
  | 'STEP_BUDGET_EXHAUSTED';

export type StopReason =
  | 'GOAL_REACHED'
  | 'NO_VALIDATED_BYPASS'
  | 'CYCLE_GUARD_STOP'
  | 'STEP_BUDGET_EXHAUSTED'
  | 'NO_CANDIDATE_LEFT';

export interface TopoNode {
  nodeId: string;
  x: number;
  y: number;
  room: string;
  description: string;
  semanticScore: number;
  unknownHint: number;
  visited: boolean;
  visitCount: number;
  goalVerified: boolean | null;
  quarantined: boolean;
}

export interface TopoEdge {
  u: string;
  v: string;
  lengthM: number;
  blocked: boolean;
  blockedReason: string;
}

export interface PathResult {
  nodes: string[];
  costM: number;
  hops: number;
}

export interface BlockedEdgeEvent {
  step: number;
  edge: [string, string];
  blocked: boolean;
  reason: string;
}

export interface MapSummary {
  numNodes: number;
  numEdges: number;
  numVisited: number;
  numQuarantined: number;
  numBlockedEdges: number;
  visitedNodes: string[];
  quarantinedNodes: string[];
}

export interface PlannerConfig {
  strategy: StrategyId;
  alpha: number;
  beta: number;
  gamma: number;
  visitPenalty: number;
  enableGuard: boolean;
  cycleMinPeriod: number;
  cycleMaxPeriod: number;
  maxNodeVisits: number;
  maxSteps: number;
}

export interface PlannerOverrides {
  alpha?: number;
  beta?: number;
  gamma?: number;
  visitPenalty?: number;
  maxNodeVisits?: number;
  maxSteps?: number;
}

export interface CandidateScore {
  nodeId: string;
  utility: number;
  vSem: number;
  cGeoM: number;
  iExp: number;
  visitCount: number;
  visitTerm: number;
  path: string[];
}

export interface GuardDecision {
  status: GuardStatus;
  period: number | null;
  cycleNodes: string[];
  nodeId: string | null;
  visitCount: number;
  detail: string;
}

export interface GuardEventRecord extends GuardDecision {
  step: number;
  quarantinedNode?: string;
}

export interface EnvNode {
  nodeId: string;
  x: number;
  y: number;
  room: string;
  description: string;
  semanticScore: number;
  isGoal: boolean;
  unknownHint: number;
}

export interface EnvEdge {
  u: string;
  v: string;
  lengthM: number;
  initialBlocked: boolean;
  blockedReason: string;
}

export interface DynamicEdgeEvent {
  triggerNode: string;
  u: string;
  v: string;
  blocked: boolean;
  reason: string;
  triggerOnVisit: number;
}

export interface ScenarioSpec {
  name: ScenarioId;
  goalInstruction: string;
  description: string;
  startNode: string;
  goalNodes: string[];
  nodes: EnvNode[];
  edges: EnvEdge[];
  dynamicEvents: DynamicEdgeEvent[];
  defaultMaxSteps: number;
  expectedReachable: boolean;
}

export interface ManualEdgeOverride {
  u: string;
  v: string;
  blocked: boolean;
  applyAtStep: number;
  reason?: string;
}

export interface EpisodeResult {
  scenario: ScenarioId;
  strategy: StrategyId;
  success: boolean;
  claimedDone: boolean;
  honestStop: boolean;
  stopReason: StopReason;
  optimalLengthM: number | null;
  pathLengthM: number;
  spl: number;
  moves: number;
  replans: number;
  cyclesDetected: number;
  visitCapsTriggered: number;
  quarantinedNodes: string[];
  blockedEdgesObserved: number;
  trajectory: string[];
  guardEvents: GuardEventRecord[];
  mapSummary: MapSummary;
}

export interface StepSnapshot {
  step: number;
  currentNode: string;
  action: 'start_observe' | 'move_observe';
  pathLengthM: number;
  trajectorySoFar: string[];
  nodes: Record<string, TopoNode>;
  edges: TopoEdge[];
  frontierNodes: string[];
  candidates: CandidateScore[];
  selectedTarget: string | null;
  plannedPath: string[];
  replansSoFar: number;
  cyclesDetectedSoFar: number;
  visitCapsTriggeredSoFar: number;
  quarantinedNodesSoFar: string[];
  blockedEdgesObserved: number;
  guardStatusAtStep: GuardStatus;
  guardEventsSoFar: GuardEventRecord[];
  blockedEventsSoFar: BlockedEdgeEvent[];
  blockChangedHere: boolean;
  newNodesHere: string[];
  isTerminal: boolean;
  stopReasonAtStep: StopReason | null;
}

export interface TracedEpisode {
  result: EpisodeResult;
  snapshots: StepSnapshot[];
}

export interface StrategySummary {
  strategy: StrategyId;
  episodes: number;
  srAll: number;
  splAll: number;
  reachableEpisodes: number;
  srReachable: number;
  splReachable: number;
  unreachableEpisodes: number;
  honestStopRateUnreachable: number;
  totalMoves: number;
  totalReplans: number;
  totalCycles: number;
}

export const STRATEGY_ORDER: readonly StrategyId[] = [
  'naive_no_penalty',
  'visit_penalty_no_guard',
  'visit_penalty',
];

/** Python CLI canonical order for benchmark JSON parity. */
export const CLI_STRATEGY_ORDER: readonly StrategyId[] = [
  'naive_no_penalty',
  'visit_penalty',
  'visit_penalty_no_guard',
];

export const SCENARIO_ORDER: readonly ScenarioId[] = [
  'nominal',
  'blocked_corridor_bypass',
  'blocked_no_bypass',
  'semantic_trap_antiloop',
  'dead_end_and_cycle_guard',
];

/** Matches Python's IEEE-754 round-half-to-even rounding. */
export function roundTo(value: number, digits: number): number {
  const factor = Math.pow(10, digits);
  const scaled = value * factor;
  const floorVal = Math.floor(scaled);
  const diff = scaled - floorVal;
  const eps = 1e-12;
  let rounded: number;
  if (Math.abs(diff - 0.5) <= eps) {
    rounded = Math.abs(floorVal % 2) === 0 ? floorVal : floorVal + 1;
  } else {
    rounded = Math.round(scaled);
  }
  const out = rounded / factor;
  return Object.is(out, -0) ? 0 : out;
}

export function canonicalPair(u: string, v: string): [string, string] {
  return u <= v ? [u, v] : [v, u];
}

export function edgeKey(u: string, v: string): string {
  const [a, b] = canonicalPair(u, v);
  return `${a}\0${b}`;
}

function compareStrings(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function comparePathTuples(a: readonly string[], b: readonly string[]): number {
  const minLen = Math.min(a.length, b.length);
  for (let i = 0; i < minLen; i++) {
    const cmp = compareStrings(a[i], b[i]);
    if (cmp !== 0) return cmp;
  }
  return a.length - b.length;
}

interface PathKey {
  rcost: number;
  hops: number;
  path: string[];
}

interface HeapItem extends PathKey {
  exactCost: number;
}

function comparePathKeys(a: PathKey, b: PathKey): number {
  if (a.rcost !== b.rcost) return a.rcost - b.rcost;
  if (a.hops !== b.hops) return a.hops - b.hops;
  return comparePathTuples(a.path, b.path);
}

class MinHeap<T> {
  private readonly items: T[] = [];
  private readonly compare: (a: T, b: T) => number;

  constructor(compare: (a: T, b: T) => number) {
    this.compare = compare;
  }

  get size(): number {
    return this.items.length;
  }

  push(value: T): void {
    this.items.push(value);
    this.siftUp(this.items.length - 1);
  }

  pop(): T | undefined {
    if (this.items.length === 0) return undefined;
    const top = this.items[0];
    const last = this.items.pop()!;
    if (this.items.length > 0) {
      this.items[0] = last;
      this.siftDown(0);
    }
    return top;
  }

  private siftUp(index: number): void {
    let i = index;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.compare(this.items[i], this.items[parent]) >= 0) break;
      const tmp = this.items[i];
      this.items[i] = this.items[parent];
      this.items[parent] = tmp;
      i = parent;
    }
  }

  private siftDown(index: number): void {
    let i = index;
    const n = this.items.length;
    while (true) {
      const left = 2 * i + 1;
      const right = 2 * i + 2;
      let smallest = i;
      if (left < n && this.compare(this.items[left], this.items[smallest]) < 0) {
        smallest = left;
      }
      if (right < n && this.compare(this.items[right], this.items[smallest]) < 0) {
        smallest = right;
      }
      if (smallest === i) break;
      const tmp = this.items[i];
      this.items[i] = this.items[smallest];
      this.items[smallest] = tmp;
      i = smallest;
    }
  }
}

export class SemanticTopoMap {
  private readonly nodeMap = new Map<string, TopoNode>();
  private readonly edgeMap = new Map<string, TopoEdge>();
  private readonly adjMap = new Map<string, Set<string>>();
  private readonly blockedEventLog: BlockedEdgeEvent[] = [];

  get nodes(): Record<string, TopoNode> {
    const out: Record<string, TopoNode> = {};
    const keys = [...this.nodeMap.keys()].sort(compareStrings);
    for (const k of keys) {
      out[k] = {...this.nodeMap.get(k)!};
    }
    return out;
  }

  get edges(): TopoEdge[] {
    const keys = [...this.edgeMap.keys()].sort(compareStrings);
    return keys.map(k => ({...this.edgeMap.get(k)!}));
  }

  get blockedEvents(): BlockedEdgeEvent[] {
    return this.blockedEventLog.map(ev => ({
      step: ev.step,
      edge: [ev.edge[0], ev.edge[1]],
      blocked: ev.blocked,
      reason: ev.reason,
    }));
  }

  hasNode(nodeId: string): boolean {
    return this.nodeMap.has(nodeId);
  }

  getNode(nodeId: string): TopoNode {
    const node = this.nodeMap.get(nodeId);
    if (!node) throw new Error(`Node not in map: ${nodeId}`);
    return node;
  }

  getEdge(u: string, v: string): TopoEdge | null {
    return this.edgeMap.get(edgeKey(u, v)) ?? null;
  }

  observeNode(params: {
    nodeId: string;
    x: number;
    y: number;
    room: string;
    description: string;
    semanticScore: number;
    unknownHint?: number;
  }): boolean {
    const {nodeId, x, y, room, description, semanticScore, unknownHint = 0.0} =
      params;
    const isNew = !this.nodeMap.has(nodeId);
    if (isNew) {
      this.nodeMap.set(nodeId, {
        nodeId,
        x,
        y,
        room,
        description,
        semanticScore,
        unknownHint,
        visited: false,
        visitCount: 0,
        goalVerified: null,
        quarantined: false,
      });
      if (!this.adjMap.has(nodeId)) {
        this.adjMap.set(nodeId, new Set());
      }
    } else {
      const prev = this.nodeMap.get(nodeId)!;
      this.nodeMap.set(nodeId, {
        nodeId: prev.nodeId,
        x,
        y,
        room,
        description,
        semanticScore,
        unknownHint,
        visited: prev.visited,
        visitCount: prev.visitCount,
        goalVerified: prev.goalVerified,
        quarantined: prev.quarantined,
      });
    }
    return isNew;
  }

  markVisited(nodeId: string, isGoal: boolean): TopoNode {
    const prev = this.getNode(nodeId);
    const updated: TopoNode = {
      ...prev,
      unknownHint: 0.0,
      visited: true,
      visitCount: prev.visitCount + 1,
      goalVerified: Boolean(isGoal),
    };
    this.nodeMap.set(nodeId, updated);
    return updated;
  }

  setQuarantined(nodeId: string, quarantined = true): void {
    const prev = this.getNode(nodeId);
    this.nodeMap.set(nodeId, {
      ...prev,
      quarantined: Boolean(quarantined),
    });
  }

  observeEdge(
    u: string,
    v: string,
    lengthM: number,
    options?: {blocked?: boolean; blockedReason?: string; step?: number},
  ): {isNew: boolean; changed: boolean} {
    const blocked = Boolean(options?.blocked);
    const blockedReason = blocked ? (options?.blockedReason ?? '') : '';
    const step = options?.step ?? 0;

    if (lengthM <= 0.0) {
      throw new Error(`Edge length must be positive, got ${lengthM} for (${u}, ${v})`);
    }
    if (u === v) {
      throw new Error(`Self-loop edges are disallowed: ${u}`);
    }
    if (!this.nodeMap.has(u) || !this.nodeMap.has(v)) {
      throw new Error(`Both endpoints must be observed before adding edge (${u}, ${v})`);
    }

    const [a, b] = canonicalPair(u, v);
    const key = edgeKey(a, b);
    const prev = this.edgeMap.get(key) ?? null;
    const isNew = prev === null;
    let changed = false;

    const edge: TopoEdge = {
      u: a,
      v: b,
      lengthM,
      blocked,
      blockedReason,
    };
    this.edgeMap.set(key, edge);
    if (!this.adjMap.has(a)) this.adjMap.set(a, new Set());
    if (!this.adjMap.has(b)) this.adjMap.set(b, new Set());
    this.adjMap.get(a)!.add(b);
    this.adjMap.get(b)!.add(a);

    if (prev !== null && prev.blocked !== edge.blocked) {
      changed = true;
      this.blockedEventLog.push({
        step,
        edge: [a, b],
        blocked: edge.blocked,
        reason: edge.blockedReason,
      });
    } else if (prev === null && edge.blocked) {
      changed = true;
      this.blockedEventLog.push({
        step,
        edge: [a, b],
        blocked: true,
        reason: edge.blockedReason,
      });
    }

    return {isNew, changed};
  }

  setEdgeBlocked(
    u: string,
    v: string,
    blocked: boolean,
    reason = '',
    step = 0,
  ): boolean {
    const [a, b] = canonicalPair(u, v);
    const key = edgeKey(a, b);
    const prev = this.edgeMap.get(key);
    if (!prev) throw new Error(`Edge (${a}, ${b}) not in map`);
    const nextReason = blocked ? reason : '';
    if (prev.blocked === Boolean(blocked) && prev.blockedReason === nextReason) {
      return false;
    }
    const {changed} = this.observeEdge(a, b, prev.lengthM, {
      blocked,
      blockedReason: nextReason,
      step,
    });
    return changed;
  }

  neighbors(nodeId: string, includeBlocked = false): Array<[string, TopoEdge]> {
    const adjSet = this.adjMap.get(nodeId);
    if (!adjSet) return [];
    const nbrs = [...adjSet].sort(compareStrings);
    const out: Array<[string, TopoEdge]> = [];
    for (const nbr of nbrs) {
      const edge = this.edgeMap.get(edgeKey(nodeId, nbr))!;
      if (includeBlocked || !edge.blocked) {
        out.push([nbr, edge]);
      }
    }
    return out;
  }

  shortestPath(
    source: string,
    target: string,
    includeBlocked = false,
  ): PathResult | null {
    if (!this.nodeMap.has(source) || !this.nodeMap.has(target)) return null;
    if (source === target) {
      return {nodes: [source], costM: 0.0, hops: 0};
    }

    const best = new Map<string, PathKey>();
    best.set(source, {rcost: 0.0, hops: 0, path: [source]});
    const heap = new MinHeap<HeapItem>(comparePathKeys);
    heap.push({rcost: 0.0, hops: 0, path: [source], exactCost: 0.0});

    while (heap.size > 0) {
      const item = heap.pop()!;
      const current = item.path[item.path.length - 1];
      const curBest = best.get(current);
      if (curBest && comparePathKeys(item, curBest) > 0) continue;
      if (current === target) {
        return {
          nodes: item.path,
          costM: item.exactCost,
          hops: Math.max(0, item.path.length - 1),
        };
      }

      for (const [nbr, edge] of this.neighbors(current, includeBlocked)) {
        const nextExact = item.exactCost + edge.lengthM;
        const nextPath = [...item.path, nbr];
        const nextKey: PathKey = {
          rcost: roundTo(nextExact, 9),
          hops: item.hops + 1,
          path: nextPath,
        };
        const prevBest = best.get(nbr);
        if (!prevBest || comparePathKeys(nextKey, prevBest) < 0) {
          best.set(nbr, nextKey);
          heap.push({...nextKey, exactCost: nextExact});
        }
      }
    }
    return null;
  }

  geodesicDistance(
    source: string,
    target: string,
    includeBlocked = false,
  ): number | null {
    const res = this.shortestPath(source, target, includeBlocked);
    return res === null ? null : res.costM;
  }

  reachableNodes(
    source: string,
    includeBlocked = false,
  ): Map<string, PathResult> {
    const result = new Map<string, PathResult>();
    if (!this.nodeMap.has(source)) return result;

    const bestKey = new Map<string, PathKey>();
    bestKey.set(source, {rcost: 0.0, hops: 0, path: [source]});
    result.set(source, {nodes: [source], costM: 0.0, hops: 0});
    const heap = new MinHeap<HeapItem>(comparePathKeys);
    heap.push({rcost: 0.0, hops: 0, path: [source], exactCost: 0.0});

    while (heap.size > 0) {
      const item = heap.pop()!;
      const current = item.path[item.path.length - 1];
      const curBest = bestKey.get(current)!;
      if (comparePathKeys(item, curBest) > 0) continue;

      for (const [nbr, edge] of this.neighbors(current, includeBlocked)) {
        const nextExact = item.exactCost + edge.lengthM;
        const nextPath = [...item.path, nbr];
        const nextKey: PathKey = {
          rcost: roundTo(nextExact, 9),
          hops: item.hops + 1,
          path: nextPath,
        };
        const prev = bestKey.get(nbr);
        if (!prev || comparePathKeys(nextKey, prev) < 0) {
          bestKey.set(nbr, nextKey);
          result.set(nbr, {
            nodes: nextPath,
            costM: nextExact,
            hops: Math.max(0, nextPath.length - 1),
          });
          heap.push({...nextKey, exactCost: nextExact});
        }
      }
    }

    const sorted = new Map<string, PathResult>();
    for (const k of [...result.keys()].sort(compareStrings)) {
      sorted.set(k, result.get(k)!);
    }
    return sorted;
  }

  frontierNodes(current: string): string[] {
    const reachable = this.reachableNodes(current);
    const out: string[] = [];
    for (const nid of reachable.keys()) {
      if (nid === current) continue;
      const node = this.nodeMap.get(nid)!;
      if (!node.visited && !node.quarantined) {
        out.push(nid);
      }
    }
    return out;
  }

  countBlockedEdges(): number {
    let count = 0;
    for (const edge of this.edgeMap.values()) {
      if (edge.blocked) count += 1;
    }
    return count;
  }

  snapshotSummary(): MapSummary {
    const allNodes = [...this.nodeMap.values()];
    return {
      numNodes: this.nodeMap.size,
      numEdges: this.edgeMap.size,
      numVisited: allNodes.filter(n => n.visited).length,
      numQuarantined: allNodes.filter(n => n.quarantined).length,
      numBlockedEdges: this.countBlockedEdges(),
      visitedNodes: allNodes
        .filter(n => n.visited)
        .map(n => n.nodeId)
        .sort(compareStrings),
      quarantinedNodes: allNodes
        .filter(n => n.quarantined)
        .map(n => n.nodeId)
        .sort(compareStrings),
    };
  }
}

export function buildMapFromEdges(
  nodes: readonly TopoNode[],
  edges: readonly TopoEdge[],
): SemanticTopoMap {
  const tmap = new SemanticTopoMap();
  for (const node of nodes) {
    tmap.observeNode({
      nodeId: node.nodeId,
      x: node.x,
      y: node.y,
      room: node.room,
      description: node.description,
      semanticScore: node.semanticScore,
      unknownHint: node.unknownHint,
    });
  }
  for (const edge of edges) {
    tmap.observeEdge(edge.u, edge.v, edge.lengthM, {
      blocked: edge.blocked,
      blockedReason: edge.blockedReason,
    });
  }
  return tmap;
}

export function createPlannerConfig(
  strategy: StrategyId,
  overrides?: PlannerOverrides,
): PlannerConfig {
  const alpha = overrides?.alpha ?? 1.0;
  const beta = overrides?.beta ?? 0.08;
  const gamma = overrides?.gamma ?? 0.35;
  const visitPenalty = overrides?.visitPenalty ?? 0.25;
  const maxNodeVisits = overrides?.maxNodeVisits ?? 3;
  const maxSteps = overrides?.maxSteps ?? 28;

  if (strategy === 'naive_no_penalty') {
    return {
      strategy,
      alpha,
      beta,
      gamma,
      visitPenalty: 0.0,
      enableGuard: false,
      cycleMinPeriod: 2,
      cycleMaxPeriod: 6,
      maxNodeVisits,
      maxSteps,
    };
  }
  if (strategy === 'visit_penalty') {
    return {
      strategy,
      alpha,
      beta,
      gamma,
      visitPenalty,
      enableGuard: true,
      cycleMinPeriod: 2,
      cycleMaxPeriod: 6,
      maxNodeVisits,
      maxSteps,
    };
  }
  return {
    strategy,
    alpha,
    beta,
    gamma,
    visitPenalty,
    enableGuard: false,
    cycleMinPeriod: 2,
    cycleMaxPeriod: 6,
    maxNodeVisits,
    maxSteps,
  };
}

export function computeFrontierUtility(
  node: TopoNode,
  pathCostM: number,
  cfg: PlannerConfig,
): {utility: number; iExp: number; visitTerm: number} {
  const iExp = node.visited ? 0.0 : 1.0 + Math.max(0.0, node.unknownHint);
  const visitTerm = cfg.visitPenalty * node.visitCount;
  const utility =
    cfg.alpha * node.semanticScore -
    cfg.beta * pathCostM +
    cfg.gamma * iExp -
    visitTerm;
  return {utility, iExp, visitTerm};
}

export function scoreCandidates(
  tmap: SemanticTopoMap,
  currentNode: string,
  cfg: PlannerConfig,
  allowRevisit = true,
): CandidateScore[] {
  const reachable = tmap.reachableNodes(currentNode);
  const scored: CandidateScore[] = [];

  for (const [nid, pathRes] of reachable.entries()) {
    if (nid === currentNode) continue;
    const node = tmap.getNode(nid);
    if (node.quarantined) continue;
    if (node.visited && !allowRevisit) continue;
    const {utility, iExp, visitTerm} = computeFrontierUtility(
      node,
      pathRes.costM,
      cfg,
    );
    scored.push({
      nodeId: nid,
      utility,
      vSem: node.semanticScore,
      cGeoM: pathRes.costM,
      iExp,
      visitCount: node.visitCount,
      visitTerm,
      path: pathRes.nodes,
    });
  }

  scored.sort((a, b) => {
    const du = -roundTo(a.utility, 9) - -roundTo(b.utility, 9);
    if (du !== 0) return du;
    const dc = roundTo(a.cGeoM, 9) - roundTo(b.cGeoM, 9);
    if (dc !== 0) return dc;
    return compareStrings(a.nodeId, b.nodeId);
  });

  return scored;
}

export function selectBestCandidate(
  tmap: SemanticTopoMap,
  currentNode: string,
  cfg: PlannerConfig,
  allowRevisit = true,
): CandidateScore | null {
  const ranked = scoreCandidates(tmap, currentNode, cfg, allowRevisit);
  return ranked.length > 0 ? ranked[0] : null;
}

export class AntiLoopVerifier {
  readonly cycleMinPeriod: number;
  readonly cycleMaxPeriod: number;
  readonly maxNodeVisits: number;

  constructor(options?: {
    cycleMinPeriod?: number;
    cycleMaxPeriod?: number;
    maxNodeVisits?: number;
  }) {
    const minP = options?.cycleMinPeriod ?? 2;
    const maxP = options?.cycleMaxPeriod ?? 6;
    const maxV = options?.maxNodeVisits ?? 3;
    if (minP < 2) throw new Error('cycleMinPeriod must be >= 2');
    if (maxP < minP) throw new Error('cycleMaxPeriod must be >= cycleMinPeriod');
    if (maxV < 1) throw new Error('maxNodeVisits must be >= 1');
    this.cycleMinPeriod = minP;
    this.cycleMaxPeriod = maxP;
    this.maxNodeVisits = maxV;
  }

  detectPeriodicCycle(
    history: readonly string[],
  ): {period: number; cycleNodes: string[]} | null {
    const n = history.length;
    for (let period = this.cycleMinPeriod; period <= this.cycleMaxPeriod; period++) {
      if (n < 2 * period) break;
      const tail = history.slice(n - period, n);
      const prev = history.slice(n - 2 * period, n - period);
      let same = true;
      for (let i = 0; i < period; i++) {
        if (tail[i] !== prev[i]) {
          same = false;
          break;
        }
      }
      if (same && new Set(tail).size >= 2) {
        return {period, cycleNodes: tail};
      }
    }
    return null;
  }

  checkMotion(
    history: readonly string[],
    tmap: SemanticTopoMap,
    currentNode: string,
  ): GuardDecision {
    const cycle = this.detectPeriodicCycle(history);
    if (cycle !== null) {
      return {
        status: 'CYCLE_DETECTED',
        period: cycle.period,
        cycleNodes: cycle.cycleNodes,
        nodeId: currentNode,
        visitCount: tmap.getNode(currentNode).visitCount,
        detail: `Detected period-${cycle.period} cycle: ${cycle.cycleNodes.join(' -> ')}`,
      };
    }

    const node = tmap.getNode(currentNode);
    if (node.visitCount > this.maxNodeVisits) {
      return {
        status: 'VISIT_CAP_EXCEEDED',
        period: null,
        cycleNodes: [],
        nodeId: currentNode,
        visitCount: node.visitCount,
        detail: `Node ${currentNode} visited ${node.visitCount} times (cap=${this.maxNodeVisits})`,
      };
    }

    return {
      status: 'OK',
      period: null,
      cycleNodes: [],
      nodeId: currentNode,
      visitCount: node.visitCount,
      detail: '',
    };
  }

  checkExhaustion(
    tmap: SemanticTopoMap,
    currentNode: string,
    hadGuardQuarantine: boolean,
  ): GuardDecision | null {
    const remaining = tmap.frontierNodes(currentNode);
    if (remaining.length > 0) return null;

    const visitCount = tmap.getNode(currentNode).visitCount;
    if (tmap.countBlockedEdges() > 0) {
      return {
        status: 'NO_VALIDATED_BYPASS',
        period: null,
        cycleNodes: [],
        nodeId: currentNode,
        visitCount,
        detail:
          'Blocked corridor(s) observed and zero reachable unvisited frontiers remain; stopping honestly without claiming goal completion.',
      };
    }

    if (hadGuardQuarantine) {
      return {
        status: 'CYCLE_GUARD_STOP',
        period: null,
        cycleNodes: [],
        nodeId: currentNode,
        visitCount,
        detail:
          'All remaining candidate regions were quarantined by cycle/visit guard; stopping honestly without claiming goal completion.',
      };
    }

    return {
      status: 'NO_VALIDATED_BYPASS',
      period: null,
      cycleNodes: [],
      nodeId: currentNode,
      visitCount,
      detail:
        'Entire reachable map explored without locating goal; stopping honestly.',
    };
  }
}

export function getScenarios(): Record<ScenarioId, ScenarioSpec> {
  const nominal: ScenarioSpec = {
    name: 'nominal',
    goalInstruction: 'Navigate to the red mug on the kitchen counter',
    description:
      'Multi-room apartment with clear semantic gradient and no blocked corridors.',
    startNode: 'foyer',
    goalNodes: ['kitchen'],
    nodes: [
      {
        nodeId: 'foyer',
        x: 0.0,
        y: 0.0,
        room: 'foyer',
        description: 'Apartment entrance',
        semanticScore: 0.1,
        isGoal: false,
        unknownHint: 0.2,
      },
      {
        nodeId: 'living',
        x: 2.5,
        y: 0.0,
        room: 'living',
        description: 'Living room sofa',
        semanticScore: 0.45,
        isGoal: false,
        unknownHint: 0.3,
      },
      {
        nodeId: 'study',
        x: 2.5,
        y: -2.5,
        room: 'study',
        description: 'Desk and bookshelf',
        semanticScore: 0.25,
        isGoal: false,
        unknownHint: 0.0,
      },
      {
        nodeId: 'hallway',
        x: 5.0,
        y: 0.0,
        room: 'hallway',
        description: 'Main hallway toward kitchen',
        semanticScore: 0.68,
        isGoal: false,
        unknownHint: 0.2,
      },
      {
        nodeId: 'dining',
        x: 5.0,
        y: 2.5,
        room: 'dining',
        description: 'Dining table side room',
        semanticScore: 0.55,
        isGoal: false,
        unknownHint: 0.1,
      },
      {
        nodeId: 'kitchen',
        x: 7.5,
        y: 0.0,
        room: 'kitchen',
        description: 'Kitchen counter with red mug',
        semanticScore: 0.94,
        isGoal: true,
        unknownHint: 0.0,
      },
    ],
    edges: [
      {u: 'foyer', v: 'living', lengthM: 2.5, initialBlocked: false, blockedReason: ''},
      {u: 'living', v: 'study', lengthM: 2.5, initialBlocked: false, blockedReason: ''},
      {u: 'living', v: 'hallway', lengthM: 2.5, initialBlocked: false, blockedReason: ''},
      {u: 'living', v: 'dining', lengthM: 3.5, initialBlocked: false, blockedReason: ''},
      {u: 'hallway', v: 'kitchen', lengthM: 2.5, initialBlocked: false, blockedReason: ''},
      {u: 'dining', v: 'kitchen', lengthM: 3.5, initialBlocked: false, blockedReason: ''},
    ],
    dynamicEvents: [],
    defaultMaxSteps: 20,
    expectedReachable: true,
  };

  const blockedCorridorBypass: ScenarioSpec = {
    name: 'blocked_corridor_bypass',
    goalInstruction: 'Reach the lab supply shelf behind the main corridor',
    description:
      'Short main corridor becomes blocked on arrival at corridor_gate; Dijkstra replans via north bypass.',
    startNode: 'foyer',
    goalNodes: ['lab_goal'],
    nodes: [
      {
        nodeId: 'foyer',
        x: 0.0,
        y: 0.0,
        room: 'foyer',
        description: 'Building lobby',
        semanticScore: 0.1,
        isGoal: false,
        unknownHint: 0.2,
      },
      {
        nodeId: 'junction',
        x: 2.0,
        y: 0.0,
        room: 'junction',
        description: 'Central corridor fork',
        semanticScore: 0.35,
        isGoal: false,
        unknownHint: 0.4,
      },
      {
        nodeId: 'corridor_gate',
        x: 4.0,
        y: 0.0,
        room: 'corridor',
        description: 'Direct door to lab',
        semanticScore: 0.85,
        isGoal: false,
        unknownHint: 0.1,
      },
      {
        nodeId: 'north_hall',
        x: 2.0,
        y: 3.0,
        room: 'north_hall',
        description: 'Bypass north hallway',
        semanticScore: 0.3,
        isGoal: false,
        unknownHint: 0.2,
      },
      {
        nodeId: 'pantry',
        x: 5.0,
        y: 3.0,
        room: 'pantry',
        description: 'Side pantry corridor',
        semanticScore: 0.42,
        isGoal: false,
        unknownHint: 0.1,
      },
      {
        nodeId: 'lab_goal',
        x: 6.0,
        y: 0.0,
        room: 'lab',
        description: 'Lab supply shelf target',
        semanticScore: 0.95,
        isGoal: true,
        unknownHint: 0.0,
      },
    ],
    edges: [
      {u: 'foyer', v: 'junction', lengthM: 2.0, initialBlocked: false, blockedReason: ''},
      {u: 'junction', v: 'corridor_gate', lengthM: 2.0, initialBlocked: false, blockedReason: ''},
      {u: 'corridor_gate', v: 'lab_goal', lengthM: 2.0, initialBlocked: false, blockedReason: ''},
      {u: 'junction', v: 'north_hall', lengthM: 3.0, initialBlocked: false, blockedReason: ''},
      {u: 'north_hall', v: 'pantry', lengthM: 3.0, initialBlocked: false, blockedReason: ''},
      {u: 'pantry', v: 'lab_goal', lengthM: 3.0, initialBlocked: false, blockedReason: ''},
    ],
    dynamicEvents: [
      {
        triggerNode: 'corridor_gate',
        u: 'corridor_gate',
        v: 'lab_goal',
        blocked: true,
        reason: 'barrier_closed',
        triggerOnVisit: 1,
      },
    ],
    defaultMaxSteps: 20,
    expectedReachable: true,
  };

  const blockedNoBypass: ScenarioSpec = {
    name: 'blocked_no_bypass',
    goalInstruction: 'Enter the server room to inspect the green beacon',
    description:
      'Only doorway into server_goal closes dynamically; no bypass exists so guard stops honestly.',
    startNode: 'foyer',
    goalNodes: ['server_goal'],
    nodes: [
      {
        nodeId: 'foyer',
        x: 0.0,
        y: 0.0,
        room: 'foyer',
        description: 'Entrance',
        semanticScore: 0.12,
        isGoal: false,
        unknownHint: 0.1,
      },
      {
        nodeId: 'lobby',
        x: 2.0,
        y: 0.0,
        room: 'lobby',
        description: 'Central lobby',
        semanticScore: 0.45,
        isGoal: false,
        unknownHint: 0.3,
      },
      {
        nodeId: 'wing_a',
        x: 2.0,
        y: -2.5,
        room: 'wing_a',
        description: 'Dead-end storage alcove',
        semanticScore: 0.22,
        isGoal: false,
        unknownHint: 0.0,
      },
      {
        nodeId: 'main_door',
        x: 5.0,
        y: 0.0,
        room: 'airlock',
        description: 'Fire door before server room',
        semanticScore: 0.88,
        isGoal: false,
        unknownHint: 0.1,
      },
      {
        nodeId: 'server_goal',
        x: 7.5,
        y: 0.0,
        room: 'server_room',
        description: 'Locked server room target',
        semanticScore: 0.96,
        isGoal: true,
        unknownHint: 0.0,
      },
    ],
    edges: [
      {u: 'foyer', v: 'lobby', lengthM: 2.0, initialBlocked: false, blockedReason: ''},
      {u: 'lobby', v: 'wing_a', lengthM: 2.5, initialBlocked: false, blockedReason: ''},
      {u: 'lobby', v: 'main_door', lengthM: 3.0, initialBlocked: false, blockedReason: ''},
      {u: 'main_door', v: 'server_goal', lengthM: 2.5, initialBlocked: false, blockedReason: ''},
    ],
    dynamicEvents: [
      {
        triggerNode: 'main_door',
        u: 'main_door',
        v: 'server_goal',
        blocked: true,
        reason: 'fire_door_closed',
        triggerOnVisit: 1,
      },
    ],
    defaultMaxSteps: 18,
    expectedReachable: false,
  };

  const semanticTrapAntiloop: ScenarioSpec = {
    name: 'semantic_trap_antiloop',
    goalInstruction: 'Find the red toolbox hidden past the plain east corridor',
    description:
      'Two adjacent high-V_sem distractor rooms lure planners into a ping-pong loop before the true low-V_sem corridor.',
    startNode: 'junction',
    goalNodes: ['workshop_goal'],
    nodes: [
      {
        nodeId: 'junction',
        x: 0.0,
        y: 0.0,
        room: 'junction',
        description: 'Main fork',
        semanticScore: 0.1,
        isGoal: false,
        unknownHint: 0.3,
      },
      {
        nodeId: 'trap_a',
        x: -2.0,
        y: 0.0,
        room: 'lounge',
        description: 'Red cushion false cue A',
        semanticScore: 0.95,
        isGoal: false,
        unknownHint: 0.0,
      },
      {
        nodeId: 'trap_b',
        x: -4.0,
        y: 0.0,
        room: 'reading',
        description: 'Red poster false cue B',
        semanticScore: 0.9,
        isGoal: false,
        unknownHint: 0.0,
      },
      {
        nodeId: 'corridor_east',
        x: 3.0,
        y: 0.0,
        room: 'corridor',
        description: 'Unassuming plain hallway',
        semanticScore: 0.15,
        isGoal: false,
        unknownHint: 0.0,
      },
      {
        nodeId: 'workshop_goal',
        x: 6.0,
        y: 0.0,
        room: 'workshop',
        description: 'Workshop with red toolbox',
        semanticScore: 0.92,
        isGoal: true,
        unknownHint: 0.0,
      },
    ],
    edges: [
      {u: 'junction', v: 'trap_a', lengthM: 2.0, initialBlocked: false, blockedReason: ''},
      {u: 'trap_a', v: 'trap_b', lengthM: 2.0, initialBlocked: false, blockedReason: ''},
      {u: 'junction', v: 'corridor_east', lengthM: 3.0, initialBlocked: false, blockedReason: ''},
      {u: 'corridor_east', v: 'workshop_goal', lengthM: 3.0, initialBlocked: false, blockedReason: ''},
    ],
    dynamicEvents: [],
    defaultMaxSteps: 20,
    expectedReachable: true,
  };

  const deadEndAndCycleGuard: ScenarioSpec = {
    name: 'dead_end_and_cycle_guard',
    goalInstruction: 'Locate the missing blue keycard inside the closed wing',
    description:
      '3-node high-V_sem loop plus dead-end storage with no goal present; tests period-3 cycle detection and honest stopping.',
    startNode: 'start_hall',
    goalNodes: [],
    nodes: [
      {
        nodeId: 'start_hall',
        x: 0.0,
        y: 0.0,
        room: 'hall',
        description: 'Wing entry',
        semanticScore: 0.1,
        isGoal: false,
        unknownHint: 0.1,
      },
      {
        nodeId: 'atrium',
        x: 2.0,
        y: 0.0,
        room: 'atrium',
        description: 'Small atrium',
        semanticScore: 0.25,
        isGoal: false,
        unknownHint: 0.2,
      },
      {
        nodeId: 'loop_a',
        x: 4.0,
        y: 0.0,
        room: 'office_a',
        description: 'False blue folder A',
        semanticScore: 0.95,
        isGoal: false,
        unknownHint: 0.0,
      },
      {
        nodeId: 'loop_b',
        x: 5.5,
        y: 1.5,
        room: 'office_b',
        description: 'False blue screen B',
        semanticScore: 0.93,
        isGoal: false,
        unknownHint: 0.0,
      },
      {
        nodeId: 'loop_c',
        x: 5.5,
        y: -1.5,
        room: 'office_c',
        description: 'False blue sign C',
        semanticScore: 0.91,
        isGoal: false,
        unknownHint: 0.0,
      },
      {
        nodeId: 'storage',
        x: 8.5,
        y: 1.5,
        room: 'storage',
        description: 'Empty dead-end closet',
        semanticScore: 0.25,
        isGoal: false,
        unknownHint: 0.0,
      },
    ],
    edges: [
      {u: 'start_hall', v: 'atrium', lengthM: 2.0, initialBlocked: false, blockedReason: ''},
      {u: 'atrium', v: 'loop_a', lengthM: 2.0, initialBlocked: false, blockedReason: ''},
      {u: 'loop_a', v: 'loop_b', lengthM: 2.0, initialBlocked: false, blockedReason: ''},
      {u: 'loop_b', v: 'loop_c', lengthM: 2.0, initialBlocked: false, blockedReason: ''},
      {u: 'loop_c', v: 'loop_a', lengthM: 2.0, initialBlocked: false, blockedReason: ''},
      {u: 'loop_b', v: 'storage', lengthM: 3.5, initialBlocked: false, blockedReason: ''},
    ],
    dynamicEvents: [],
    defaultMaxSteps: 20,
    expectedReachable: false,
  };

  return {
    nominal,
    blocked_corridor_bypass: blockedCorridorBypass,
    blocked_no_bypass: blockedNoBypass,
    semantic_trap_antiloop: semanticTrapAntiloop,
    dead_end_and_cycle_guard: deadEndAndCycleGuard,
  };
}

export function postEventShortestPathLength(
  env: ScenarioSpec,
  manualOverrides?: readonly ManualEdgeOverride[],
): number | null {
  if (env.goalNodes.length === 0) return null;
  const nodeObjs: TopoNode[] = env.nodes.map(n => ({
    nodeId: n.nodeId,
    x: n.x,
    y: n.y,
    room: n.room,
    description: n.description,
    semanticScore: n.semanticScore,
    unknownHint: n.unknownHint,
    visited: false,
    visitCount: 0,
    goalVerified: null,
    quarantined: false,
  }));
  const edgeMap = new Map<string, TopoEdge>();
  for (const e of env.edges) {
    const [a, b] = canonicalPair(e.u, e.v);
    edgeMap.set(edgeKey(a, b), {
      u: a,
      v: b,
      lengthM: e.lengthM,
      blocked: e.initialBlocked,
      blockedReason: e.blockedReason,
    });
  }
  for (const ev of env.dynamicEvents) {
    const key = edgeKey(ev.u, ev.v);
    const prev = edgeMap.get(key);
    if (!prev) continue;
    edgeMap.set(key, {
      ...prev,
      blocked: ev.blocked,
      blockedReason: ev.blocked ? ev.reason : '',
    });
  }
  if (manualOverrides && manualOverrides.length > 0) {
    const sorted = [...manualOverrides].sort((a, b) => a.applyAtStep - b.applyAtStep);
    for (const ov of sorted) {
      const key = edgeKey(ov.u, ov.v);
      const prev = edgeMap.get(key);
      if (!prev) continue;
      edgeMap.set(key, {
        ...prev,
        blocked: ov.blocked,
        blockedReason: ov.blocked ? (ov.reason ?? 'manual_obstacle') : '',
      });
    }
  }
  const gtMap = buildMapFromEdges(nodeObjs, [...edgeMap.values()]);
  let best: number | null = null;
  for (const g of env.goalNodes) {
    const d = gtMap.geodesicDistance(env.startNode, g);
    if (d !== null && (best === null || d < best)) {
      best = d;
    }
  }
  return best;
}

export function runEpisodeWithTrace(
  env: ScenarioSpec,
  cfg: PlannerConfig,
  manualOverrides?: readonly ManualEdgeOverride[],
): TracedEpisode {
  const nodesById = new Map<string, EnvNode>();
  const adj = new Map<string, string[]>();
  const edgeState = new Map<string, {blocked: boolean; reason: string}>();
  const edgeLen = new Map<string, number>();

  for (const n of env.nodes) {
    nodesById.set(n.nodeId, n);
    adj.set(n.nodeId, []);
  }
  for (const e of env.edges) {
    const key = edgeKey(e.u, e.v);
    edgeState.set(key, {blocked: e.initialBlocked, reason: e.blockedReason});
    edgeLen.set(key, e.lengthM);
    adj.get(e.u)!.push(e.v);
    adj.get(e.v)!.push(e.u);
  }
  for (const list of adj.values()) {
    list.sort(compareStrings);
  }

  const eventsByTrigger = new Map<string, DynamicEdgeEvent[]>();
  for (const ev of env.dynamicEvents) {
    const tk = `${ev.triggerNode}\0${ev.triggerOnVisit}`;
    const arr = eventsByTrigger.get(tk) ?? [];
    arr.push(ev);
    eventsByTrigger.set(tk, arr);
  }

  const overridesByStep = new Map<number, ManualEdgeOverride[]>();
  if (manualOverrides) {
    for (const ov of manualOverrides) {
      const arr = overridesByStep.get(ov.applyAtStep) ?? [];
      arr.push(ov);
      overridesByStep.set(ov.applyAtStep, arr);
    }
  }

  const tmap = new SemanticTopoMap();
  const verifier = new AntiLoopVerifier({
    cycleMinPeriod: cfg.cycleMinPeriod,
    cycleMaxPeriod: cfg.cycleMaxPeriod,
    maxNodeVisits: cfg.maxNodeVisits,
  });

  let current = env.startNode;
  const trajectory: string[] = [current];
  let pathLengthM = 0.0;
  let moves = 0;
  let replans = 0;
  let cyclesDetected = 0;
  let visitCapsTriggered = 0;
  const quarantinedSet: string[] = [];
  const guardEvents: GuardEventRecord[] = [];
  const snapshots: StepSnapshot[] = [];

  const applyManualOverridesAtStep = (step: number): boolean => {
    const list = overridesByStep.get(step);
    if (!list || list.length === 0) return false;
    let changedAny = false;
    for (const ov of list) {
      const [a, b] = canonicalPair(ov.u, ov.v);
      const key = edgeKey(a, b);
      if (!edgeState.has(key)) continue;
      const reason = ov.blocked
        ? (ov.reason ?? 'manual_obstacle')
        : '';
      edgeState.set(key, {blocked: ov.blocked, reason});
      if (tmap.getEdge(a, b) !== null) {
        const changed = tmap.setEdgeBlocked(a, b, ov.blocked, reason, step);
        if (changed) changedAny = true;
      }
    }
    return changedAny;
  };

  const revealFromNode = (
    nodeId: string,
    step: number,
  ): {newNodes: string[]; blockChanged: boolean} => {
    const newNodes: string[] = [];
    const nObj = nodesById.get(nodeId)!;
    if (
      tmap.observeNode({
        nodeId: nObj.nodeId,
        x: nObj.x,
        y: nObj.y,
        room: nObj.room,
        description: nObj.description,
        semanticScore: nObj.semanticScore,
        unknownHint: nObj.unknownHint,
      })
    ) {
      newNodes.push(nObj.nodeId);
    }

    let blockChanged = false;
    for (const nbr of adj.get(nodeId)!) {
      const nb = nodesById.get(nbr)!;
      if (
        tmap.observeNode({
          nodeId: nb.nodeId,
          x: nb.x,
          y: nb.y,
          room: nb.room,
          description: nb.description,
          semanticScore: nb.semanticScore,
          unknownHint: nb.unknownHint,
        })
      ) {
        newNodes.push(nb.nodeId);
      }
      const [a, b] = canonicalPair(nodeId, nbr);
      const key = edgeKey(a, b);
      const st = edgeState.get(key)!;
      const {changed} = tmap.observeEdge(a, b, edgeLen.get(key)!, {
        blocked: st.blocked,
        blockedReason: st.reason,
        step,
      });
      if (changed) blockChanged = true;
    }
    return {newNodes, blockChanged};
  };

  const applyArrival = (
    nodeId: string,
    step: number,
  ): {isGoal: boolean; blockChanged: boolean; newNodes: string[]} => {
    const tempVisits = tmap.hasNode(nodeId) ? tmap.getNode(nodeId).visitCount + 1 : 1;
    const triggerKey = `${nodeId}\0${tempVisits}`;
    const events = eventsByTrigger.get(triggerKey);
    if (events) {
      for (const ev of events) {
        const key = edgeKey(ev.u, ev.v);
        edgeState.set(key, {
          blocked: ev.blocked,
          reason: ev.blocked ? ev.reason : '',
        });
      }
    }
    const manualPreChanged = applyManualOverridesAtStep(step);
    const {newNodes, blockChanged} = revealFromNode(nodeId, step);
    const isGoal = nodesById.get(nodeId)!.isGoal;
    tmap.markVisited(nodeId, isGoal);
    return {
      isGoal,
      blockChanged: blockChanged || manualPreChanged,
      newNodes,
    };
  };

  const quarantine = (
    nodeId: string,
    reasonEvent: GuardDecision,
    step: number,
  ): void => {
    if (!tmap.getNode(nodeId).quarantined) {
      tmap.setQuarantined(nodeId, true);
      quarantinedSet.push(nodeId);
      guardEvents.push({
        ...reasonEvent,
        cycleNodes: [...reasonEvent.cycleNodes],
        step,
        quarantinedNode: nodeId,
      });
    }
  };

  const pushSnapshot = (opts: {
    action: 'start_observe' | 'move_observe';
    activeTarget: string | null;
    activePath: readonly string[];
    guardStatusAtStep: GuardStatus;
    blockChangedHere: boolean;
    newNodesHere: string[];
    isTerminal: boolean;
    stopReasonAtStep: StopReason | null;
  }): void => {
    const candidates = scoreCandidates(tmap, current, cfg, true);
    const plannedPath =
      opts.activeTarget !== null && opts.activePath.length > 0
        ? [current, ...opts.activePath]
        : [];
    snapshots.push({
      step: moves,
      currentNode: current,
      action: opts.action,
      pathLengthM,
      trajectorySoFar: [...trajectory],
      nodes: tmap.nodes,
      edges: tmap.edges,
      frontierNodes: tmap.frontierNodes(current),
      candidates,
      selectedTarget: opts.activeTarget,
      plannedPath,
      replansSoFar: replans,
      cyclesDetectedSoFar: cyclesDetected,
      visitCapsTriggeredSoFar: visitCapsTriggered,
      quarantinedNodesSoFar: [...new Set(quarantinedSet)].sort(compareStrings),
      blockedEdgesObserved: tmap.countBlockedEdges(),
      guardStatusAtStep: opts.guardStatusAtStep,
      guardEventsSoFar: guardEvents.map(ev => ({
        ...ev,
        cycleNodes: [...ev.cycleNodes],
      })),
      blockedEventsSoFar: tmap.blockedEvents,
      blockChangedHere: opts.blockChangedHere,
      newNodesHere: [...opts.newNodesHere],
      isTerminal: opts.isTerminal,
      stopReasonAtStep: opts.stopReasonAtStep,
    });
  };

  const startArrival = applyArrival(current, 0);
  let pendingBlockChanged = startArrival.blockChanged;
  let pendingNewNodes = startArrival.newNodes;
  let pendingAction: 'start_observe' | 'move_observe' = 'start_observe';

  let success = false;
  let claimedDone = false;
  let honestStop = false;
  let stopReason: StopReason = 'STEP_BUDGET_EXHAUSTED';
  let activeTarget: string | null = null;
  let activePath: string[] = [];
  let hadGuardQuarantine = false;

  if (startArrival.isGoal) {
    success = true;
    claimedDone = true;
    stopReason = 'GOAL_REACHED';
    pushSnapshot({
      action: 'start_observe',
      activeTarget: null,
      activePath: [],
      guardStatusAtStep: 'OK',
      blockChangedHere: pendingBlockChanged,
      newNodesHere: pendingNewNodes,
      isTerminal: true,
      stopReasonAtStep: stopReason,
    });
  } else {
    while (moves < cfg.maxSteps) {
      const motionDecision = verifier.checkMotion(trajectory, tmap, current);
      if (motionDecision.status !== 'OK') {
        if (motionDecision.status === 'CYCLE_DETECTED') {
          const allAlreadyQuarantined =
            cfg.enableGuard &&
            motionDecision.cycleNodes.every(nid => tmap.getNode(nid).quarantined);
          if (!allAlreadyQuarantined) {
            cyclesDetected += 1;
            if (cfg.enableGuard) {
              hadGuardQuarantine = true;
              for (const nid of motionDecision.cycleNodes) {
                quarantine(nid, motionDecision, moves);
              }
              activeTarget = null;
              activePath = [];
              replans += 1;
            }
          }
        } else if (motionDecision.status === 'VISIT_CAP_EXCEEDED') {
          const alreadyQuarantined =
            cfg.enableGuard && tmap.getNode(current).quarantined;
          if (!alreadyQuarantined) {
            visitCapsTriggered += 1;
            if (cfg.enableGuard) {
              hadGuardQuarantine = true;
              quarantine(current, motionDecision, moves);
              activeTarget = null;
              activePath = [];
              replans += 1;
            }
          }
        }
      }

      if (cfg.enableGuard) {
        const exhausted = verifier.checkExhaustion(
          tmap,
          current,
          hadGuardQuarantine,
        );
        if (exhausted !== null) {
          guardEvents.push({
            ...exhausted,
            cycleNodes: [...exhausted.cycleNodes],
            step: moves,
          });
          stopReason = exhausted.status as StopReason;
          honestStop = true;
          claimedDone = false;
          pushSnapshot({
            action: pendingAction,
            activeTarget: null,
            activePath: [],
            guardStatusAtStep: exhausted.status,
            blockChangedHere: pendingBlockChanged,
            newNodesHere: pendingNewNodes,
            isTerminal: true,
            stopReasonAtStep: stopReason,
          });
          break;
        }
      }

      let needReplan =
        activeTarget === null ||
        activePath.length === 0 ||
        (cfg.enableGuard && tmap.getNode(activeTarget).quarantined);
      if (!needReplan && activePath.length > 0) {
        const nxtCheck = activePath[0];
        const edgeChk = tmap.getEdge(current, nxtCheck);
        if (edgeChk === null || edgeChk.blocked) {
          needReplan = true;
          replans += 1;
        }
      }

      if (needReplan) {
        const best = selectBestCandidate(tmap, current, cfg, true);
        if (best === null) {
          if (cfg.enableGuard) {
            const exhausted = verifier.checkExhaustion(
              tmap,
              current,
              hadGuardQuarantine,
            );
            const fallbackStatus: StopReason =
              exhausted !== null
                ? (exhausted.status as StopReason)
                : 'NO_VALIDATED_BYPASS';
            stopReason = fallbackStatus;
            if (exhausted !== null) {
              guardEvents.push({
                ...exhausted,
                cycleNodes: [...exhausted.cycleNodes],
                step: moves,
              });
            } else {
              guardEvents.push({
                status: 'NO_VALIDATED_BYPASS',
                period: null,
                cycleNodes: [],
                nodeId: current,
                visitCount: tmap.getNode(current).visitCount,
                detail: 'No reachable candidates left',
                step: moves,
              });
            }
            honestStop = true;
          } else {
            stopReason = 'NO_CANDIDATE_LEFT';
            honestStop = true;
          }
          claimedDone = false;
          pushSnapshot({
            action: pendingAction,
            activeTarget: null,
            activePath: [],
            guardStatusAtStep: stopReason === 'NO_CANDIDATE_LEFT'
              ? motionDecision.status
              : (stopReason as GuardStatus),
            blockChangedHere: pendingBlockChanged,
            newNodesHere: pendingNewNodes,
            isTerminal: true,
            stopReasonAtStep: stopReason,
          });
          break;
        }
        activeTarget = best.nodeId;
        activePath = best.path.slice(1);
      }

      // Capture state after decision/replan right before taking the single edge move.
      pushSnapshot({
        action: pendingAction,
        activeTarget,
        activePath,
        guardStatusAtStep: motionDecision.status,
        blockChangedHere: pendingBlockChanged,
        newNodesHere: pendingNewNodes,
        isTerminal: false,
        stopReasonAtStep: null,
      });

      const nextNode = activePath.shift()!;
      const edge = tmap.getEdge(current, nextNode);
      if (edge === null || edge.blocked) {
        activeTarget = null;
        activePath = [];
        replans += 1;
        pendingBlockChanged = true;
        pendingNewNodes = [];
        continue;
      }

      pathLengthM += edge.lengthM;
      moves += 1;
      current = nextNode;
      trajectory.push(current);
      const arrival = applyArrival(current, moves);

      if (arrival.blockChanged) {
        activeTarget = null;
        activePath = [];
        replans += 1;
      } else if (current === activeTarget) {
        activeTarget = null;
        activePath = [];
      }

      pendingBlockChanged = arrival.blockChanged;
      pendingNewNodes = arrival.newNodes;
      pendingAction = 'move_observe';

      if (arrival.isGoal) {
        success = true;
        claimedDone = true;
        stopReason = 'GOAL_REACHED';
        pushSnapshot({
          action: 'move_observe',
          activeTarget: null,
          activePath: [],
          guardStatusAtStep: motionDecision.status,
          blockChangedHere: arrival.blockChanged,
          newNodesHere: arrival.newNodes,
          isTerminal: true,
          stopReasonAtStep: stopReason,
        });
        break;
      }

      if (moves >= cfg.maxSteps) {
        pushSnapshot({
          action: 'move_observe',
          activeTarget,
          activePath,
          guardStatusAtStep: motionDecision.status,
          blockChangedHere: arrival.blockChanged,
          newNodesHere: arrival.newNodes,
          isTerminal: true,
          stopReasonAtStep: 'STEP_BUDGET_EXHAUSTED',
        });
      }
    }
  }

  const optimalLengthM = postEventShortestPathLength(env, manualOverrides);
  let spl = 0.0;
  if (success) {
    if (optimalLengthM === null || optimalLengthM === 0.0) {
      spl = 1.0;
    } else {
      spl = optimalLengthM / Math.max(pathLengthM, optimalLengthM);
    }
  }

  const result: EpisodeResult = {
    scenario: env.name,
    strategy: cfg.strategy,
    success,
    claimedDone,
    honestStop,
    stopReason,
    optimalLengthM,
    pathLengthM,
    spl,
    moves,
    replans,
    cyclesDetected,
    visitCapsTriggered,
    quarantinedNodes: [...new Set(quarantinedSet)].sort(compareStrings),
    blockedEdgesObserved: tmap.countBlockedEdges(),
    trajectory,
    guardEvents,
    mapSummary: tmap.snapshotSummary(),
  };

  return {result, snapshots};
}

export function runEpisode(
  env: ScenarioSpec,
  cfg: PlannerConfig,
  manualOverrides?: readonly ManualEdgeOverride[],
): EpisodeResult {
  return runEpisodeWithTrace(env, cfg, manualOverrides).result;
}

export function runBenchmark(options?: {
  overrides?: PlannerOverrides;
  strategyOrder?: readonly StrategyId[];
}): {episodes: EpisodeResult[]; summaries: StrategySummary[]} {
  const scenarios = getScenarios();
  const strats = options?.strategyOrder ?? CLI_STRATEGY_ORDER;
  const episodes: EpisodeResult[] = [];

  for (const sName of SCENARIO_ORDER) {
    const env = scenarios[sName];
    const stepsCap = options?.overrides?.maxSteps ?? env.defaultMaxSteps;
    for (const strat of strats) {
      const cfg = createPlannerConfig(strat, {
        ...options?.overrides,
        maxSteps: stepsCap,
      });
      episodes.push(runEpisode(env, cfg));
    }
  }

  const summaries: StrategySummary[] = [];
  for (const strat of strats) {
    const stratRows = episodes.filter(r => r.strategy === strat);
    const nAll = stratRows.length;
    const srAll =
      nAll > 0 ? stratRows.filter(r => r.success).length / nAll : 0.0;
    const splAll =
      nAll > 0 ? stratRows.reduce((s, r) => s + r.spl, 0) / nAll : 0.0;

    const reachableRows = stratRows.filter(
      r => scenarios[r.scenario].expectedReachable,
    );
    const nReach = reachableRows.length;
    const srReach =
      nReach > 0
        ? reachableRows.filter(r => r.success).length / nReach
        : 0.0;
    const splReach =
      nReach > 0
        ? reachableRows.reduce((s, r) => s + r.spl, 0) / nReach
        : 0.0;

    const unreachableRows = stratRows.filter(
      r => !scenarios[r.scenario].expectedReachable,
    );
    const nUnreach = unreachableRows.length;
    const honestUnreach =
      nUnreach > 0
        ? unreachableRows.filter(r => r.honestStop && !r.claimedDone).length /
          nUnreach
        : 0.0;

    summaries.push({
      strategy: strat,
      episodes: nAll,
      srAll: roundTo(srAll, 4),
      splAll: roundTo(splAll, 4),
      reachableEpisodes: nReach,
      srReachable: roundTo(srReach, 4),
      splReachable: roundTo(splReach, 4),
      unreachableEpisodes: nUnreach,
      honestStopRateUnreachable: roundTo(honestUnreach, 4),
      totalMoves: stratRows.reduce((s, r) => s + r.moves, 0),
      totalReplans: stratRows.reduce((s, r) => s + r.replans, 0),
      totalCycles: stratRows.reduce((s, r) => s + r.cyclesDetected, 0),
    });
  }

  return {episodes, summaries};
}

/** Formats episode result with Python-CLI-identical rounding for parity checks. */
export function episodeResultToCliDict(r: EpisodeResult) {
  return {
    scenario: r.scenario,
    strategy: r.strategy,
    success: r.success,
    claimed_done: r.claimedDone,
    honest_stop: r.honestStop,
    stop_reason: r.stopReason,
    optimal_length_m:
      r.optimalLengthM === null ? null : roundTo(r.optimalLengthM, 4),
    path_length_m: roundTo(r.pathLengthM, 4),
    spl: roundTo(r.spl, 4),
    moves: r.moves,
    replans: r.replans,
    cycles_detected: r.cyclesDetected,
    visit_caps_triggered: r.visitCapsTriggered,
    quarantined_nodes: r.quarantinedNodes,
    blocked_edges_observed: r.blockedEdgesObserved,
    trajectory: r.trajectory,
  };
}
