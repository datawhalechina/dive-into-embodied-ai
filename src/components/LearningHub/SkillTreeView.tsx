import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import Link from '@docusaurus/Link';
import {
  Activity,
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Bot,
  Box,
  CheckCircle2,
  Circle,
  Compass,
  Cpu,
  Eye,
  FlaskConical,
  Footprints,
  Globe,
  Layers,
  Navigation,
  Network,
  PawPrint,
  RotateCcw,
  ScanEye,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {LABS, type LabId, type LabMeta} from '../LabsArcade/data';
import {labsText} from '../LabsArcade/messages';
import {loadExploredIds} from '../LabsArcade/progress';
import {
  loadLearnedChapterIds,
  stringArraysEqual,
  subscribeLearningProgress,
} from '@site/src/utils/learningProgress';
import {
  SKILL_EDGES,
  SKILL_LAYERS,
  SKILL_NODES,
  SKILL_NODE_MAP,
  SKILL_PATHS,
  SKILL_PATH_MAP,
  UNIQUE_SKILL_CHAPTER_IDS,
  UNIQUE_SKILL_LAB_IDS,
  computeNodeProgress,
  computePathProgress,
  getDependencyClosure,
  getDirectNext,
  getDirectPrereqs,
  getPathEdgeIds,
  type HubCardAnchor,
  type SkillEdge,
  type SkillLayerIndex,
  type SkillNodeId,
  type SkillNodeMeta,
  type SkillPathId,
} from './skillTreeData';
import type {hubText} from './messages';
import styles from './styles.module.css';

type HubText = ReturnType<typeof hubText>;

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const LAB_MAP: Readonly<Record<LabId, LabMeta>> = Object.fromEntries(
  LABS.map(lab => [lab.id, lab]),
) as Record<LabId, LabMeta>;

const NODE_ICONS: Record<SkillNodeId, React.ComponentType<{size?: number; 'aria-hidden'?: boolean}>> = {
  intro: Compass,
  perception: ScanEye,
  control: Activity,
  simulation: Box,
  ros2: Network,
  rl: Sparkles,
  vlm: Eye,
  vla: Cpu,
  'world-model': Globe,
  rua: ShieldCheck,
  quadruped: PawPrint,
  'robot-arm': Bot,
  'mobile-manipulation': Navigation,
  humanoid: Footprints,
};

interface ComputedEdgePath {
  edge: SkillEdge;
  d: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

function formatTemplate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));
}

function stageLabel(layer: SkillLayerIndex, text: HubText): string {
  return text.stStages[layer];
}

function computeEdgeGeometry(
  edge: SkillEdge,
  fromRect: DOMRect,
  toRect: DOMRect,
  boardRect: DOMRect,
  ruaRect: DOMRect | undefined,
): ComputedEdgePath {
  const rel = (rect: DOMRect) => ({
    left: rect.left - boardRect.left,
    right: rect.right - boardRect.left,
    top: rect.top - boardRect.top,
    bottom: rect.bottom - boardRect.top,
    cx: rect.left - boardRect.left + rect.width / 2,
    cy: rect.top - boardRect.top + rect.height / 2,
    width: rect.width,
  });

  const a = rel(fromRect);
  const b = rel(toRect);

  if (edge.kind === 'intra') {
    const startX = a.right;
    const startY = a.cy;
    const endX = b.left;
    const endY = b.cy;
    const span = Math.max(12, Math.abs(endX - startX) * 0.45);
    return {
      edge,
      d: `M ${startX.toFixed(1)} ${startY.toFixed(1)} C ${(startX + span).toFixed(1)} ${startY.toFixed(1)}, ${(endX - span).toFixed(1)} ${endY.toFixed(1)}, ${endX.toFixed(1)} ${endY.toFixed(1)}`,
      startX,
      startY,
      endX,
      endY,
    };
  }

  if (edge.kind === 'cross' && ruaRect) {
    const r = rel(ruaRect);
    const startX = a.cx;
    const startY = a.bottom;
    const endX = b.cx;
    const endY = b.top;

    // Route left-column shortcut around the left gutter of RUA.
    if (edge.from === 'rl' && edge.to === 'quadruped') {
      const gutterX = Math.max(8, Math.min(a.cx, b.cx, r.left - 24));
      return {
        edge,
        d: `M ${startX.toFixed(1)} ${startY.toFixed(1)} C ${gutterX.toFixed(1)} ${(startY + 40).toFixed(1)}, ${gutterX.toFixed(1)} ${(endY - 40).toFixed(1)}, ${endX.toFixed(1)} ${endY.toFixed(1)}`,
        startX,
        startY,
        endX,
        endY,
      };
    }

    // Route right-column shortcut around the right gutter of RUA.
    if (edge.from === 'world-model' && edge.to === 'humanoid') {
      const gutterX = Math.min(boardRect.width - 8, Math.max(a.cx, b.cx, r.right + 24));
      return {
        edge,
        d: `M ${startX.toFixed(1)} ${startY.toFixed(1)} C ${gutterX.toFixed(1)} ${(startY + 40).toFixed(1)}, ${gutterX.toFixed(1)} ${(endY - 40).toFixed(1)}, ${endX.toFixed(1)} ${endY.toFixed(1)}`,
        startX,
        startY,
        endX,
        endY,
      };
    }

    // Route diagonal cross-layer edges along the closer outer flank of the centered L3 node.
    const routeRight = edge.from === 'vla' || edge.to === 'humanoid';
    const flankX = routeRight
      ? Math.min(boardRect.width - 10, r.right + (edge.id === 'rl-humanoid' ? 26 : 16))
      : Math.max(10, r.left - 16);
    const c1y = startY + (r.top - startY) * 0.55;
    return {
      edge,
      d: `M ${startX.toFixed(1)} ${startY.toFixed(1)} C ${startX.toFixed(1)} ${c1y.toFixed(1)}, ${flankX.toFixed(1)} ${r.cy.toFixed(1)}, ${endX.toFixed(1)} ${endY.toFixed(1)}`,
      startX,
      startY,
      endX,
      endY,
    };
  }

  // Standard adjacent-layer vertical cubic Bezier.
  const startX = a.cx;
  const startY = a.bottom;
  const endX = b.cx;
  const endY = b.top;
  const midY = startY + (endY - startY) * 0.5;
  return {
    edge,
    d: `M ${startX.toFixed(1)} ${startY.toFixed(1)} C ${startX.toFixed(1)} ${midY.toFixed(1)}, ${endX.toFixed(1)} ${midY.toFixed(1)}, ${endX.toFixed(1)} ${endY.toFixed(1)}`,
    startX,
    startY,
    endX,
    endY,
  };
}

function getNeighborNode(currentId: SkillNodeId, key: string): SkillNodeId | null {
  const current = SKILL_NODE_MAP[currentId];
  const sameLayer = SKILL_NODES.filter(node => node.layer === current.layer).sort((a, b) => a.col - b.col);
  const idx = sameLayer.findIndex(node => node.id === currentId);

  if (key === 'ArrowRight') {
    return sameLayer[(idx + 1) % sameLayer.length]?.id ?? null;
  }
  if (key === 'ArrowLeft') {
    return sameLayer[(idx - 1 + sameLayer.length) % sameLayer.length]?.id ?? null;
  }

  const targetLayer =
    key === 'ArrowDown'
      ? Math.min(4, current.layer + 1)
      : key === 'ArrowUp'
        ? Math.max(0, current.layer - 1)
        : current.layer;
  if (targetLayer === current.layer) return null;

  const candidates = SKILL_NODES.filter(node => node.layer === targetLayer);
  const currentCenter = current.col + (current.colSpan ?? 1) / 2;
  let best: SkillNodeMeta | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const node of candidates) {
    const center = node.col + (node.colSpan ?? 1) / 2;
    const dist = Math.abs(center - currentCenter);
    if (dist < bestDist) {
      bestDist = dist;
      best = node;
    }
  }
  return best?.id ?? null;
}

export default function SkillTreeView({
  kind,
  text,
  motionPaused,
  onJumpToCategory,
}: {
  kind: 'practices' | 'foundations';
  text: HubText;
  motionPaused: boolean;
  onJumpToCategory: (anchor: HubCardAnchor) => void;
}) {
  const labMessages = useMemo(() => labsText(), []);
  const defaultNodeId: SkillNodeId = kind === 'practices' ? 'quadruped' : 'vla';
  const [selectedNodeId, setSelectedNodeId] = useState<SkillNodeId>(defaultNodeId);
  const [activePath, setActivePath] = useState<SkillPathId | null>(null);
  const [learnedIds, setLearnedIds] = useState<string[]>([]);
  const [exploredLabIds, setExploredLabIds] = useState<LabId[]>([]);
  const [boardSize, setBoardSize] = useState<{width: number; height: number}>({width: 0, height: 0});
  const [edgePaths, setEdgePaths] = useState<ComputedEdgePath[]>([]);

  const boardRef = useRef<HTMLDivElement | null>(null);
  const inspectorRef = useRef<HTMLElement | null>(null);
  const nodeRefs = useRef<Partial<Record<SkillNodeId, HTMLButtonElement | null>>>({});

  // Hydrate progress from localStorage after mount and keep synced across tabs.
  useEffect(() => {
    const sync = () => {
      const nextLearned = loadLearnedChapterIds();
      const nextExplored = loadExploredIds();
      setLearnedIds(prev => (stringArraysEqual(prev, nextLearned) ? prev : nextLearned));
      setExploredLabIds(prev => (stringArraysEqual(prev, nextExplored) ? prev : nextExplored));
    };
    sync();
    return subscribeLearningProgress(sync);
  }, []);

  const learnedSet = useMemo(() => new Set(learnedIds), [learnedIds]);
  const exploredSet = useMemo(() => new Set(exploredLabIds), [exploredLabIds]);

  const overallStats = useMemo(() => {
    const chaptersDone = UNIQUE_SKILL_CHAPTER_IDS.reduce((sum, id) => sum + (learnedSet.has(id) ? 1 : 0), 0);
    const labsDone = UNIQUE_SKILL_LAB_IDS.reduce((sum, id) => sum + (exploredSet.has(id) ? 1 : 0), 0);
    return {
      chaptersDone,
      chaptersTotal: UNIQUE_SKILL_CHAPTER_IDS.length,
      labsDone,
      labsTotal: UNIQUE_SKILL_LAB_IDS.length,
    };
  }, [exploredSet, learnedSet]);

  const selectedNode = SKILL_NODE_MAP[selectedNodeId];
  const selectedText = text.stNodes[selectedNodeId];
  const selectedProgress = useMemo(
    () => computeNodeProgress(selectedNode, learnedSet, exploredSet),
    [exploredSet, learnedSet, selectedNode],
  );
  const directPrereqs = useMemo(() => getDirectPrereqs(selectedNodeId), [selectedNodeId]);
  const directNext = useMemo(() => getDirectNext(selectedNodeId), [selectedNodeId]);
  const dependencyClosure = useMemo(() => getDependencyClosure(selectedNodeId), [selectedNodeId]);

  const activePathMeta = activePath ? SKILL_PATH_MAP[activePath] : null;
  const activePathSet = useMemo(
    () => (activePath ? new Set(SKILL_PATH_MAP[activePath].nodeIds) : null),
    [activePath],
  );
  const activePathEdges = useMemo(() => (activePath ? getPathEdgeIds(activePath) : null), [activePath]);
  const activePathStats = useMemo(
    () => (activePath ? computePathProgress(activePath, learnedSet, exploredSet) : null),
    [activePath, exploredSet, learnedSet],
  );

  const measureEdges = useCallback(() => {
    const board = boardRef.current;
    if (!board) return;
    const boardRect = board.getBoundingClientRect();
    if (boardRect.width < 10 || boardRect.height < 10) return;

    const ruaRect = nodeRefs.current.rua?.getBoundingClientRect();
    const nextPaths: ComputedEdgePath[] = [];
    for (const edge of SKILL_EDGES) {
      const fromEl = nodeRefs.current[edge.from];
      const toEl = nodeRefs.current[edge.to];
      if (!fromEl || !toEl) continue;
      nextPaths.push(
        computeEdgeGeometry(edge, fromEl.getBoundingClientRect(), toEl.getBoundingClientRect(), boardRect, ruaRect),
      );
    }
    setBoardSize({width: Math.round(boardRect.width), height: Math.round(boardRect.height)});
    setEdgePaths(nextPaths);
  }, []);

  useIsomorphicLayoutEffect(() => {
    measureEdges();
    const board = boardRef.current;
    if (!board) return undefined;

    let rafId = 0;
    const scheduleMeasure = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        measureEdges();
      });
    };

    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleMeasure) : null;
    observer?.observe(board);
    window.addEventListener('resize', scheduleMeasure);

    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(scheduleMeasure).catch(() => undefined);
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener('resize', scheduleMeasure);
    };
  }, [activePath, measureEdges, text.stTitle]);

  const handleTogglePath = (pathId: SkillPathId) => {
    if (activePath === pathId) {
      setActivePath(null);
      return;
    }
    setActivePath(pathId);
    const nodes = SKILL_PATH_MAP[pathId].nodeIds;
    if (!nodes.includes(selectedNodeId)) {
      setSelectedNodeId(nodes[0]);
    }
  };

  const handleClearHighlight = () => {
    setActivePath(null);
  };

  const handleSelectNode = (nodeId: SkillNodeId, focusButton = false) => {
    setSelectedNodeId(nodeId);
    if (focusButton) {
      nodeRefs.current[nodeId]?.focus();
    }
  };

  const handleSectionKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape' && activePath) {
      event.preventDefault();
      setActivePath(null);
    }
  };

  const handleBoardKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (
      event.key !== 'ArrowRight' &&
      event.key !== 'ArrowLeft' &&
      event.key !== 'ArrowDown' &&
      event.key !== 'ArrowUp'
    ) {
      return;
    }
    const target = event.target as HTMLElement | null;
    const rawId = target?.getAttribute('data-skill-node-id') as SkillNodeId | null;
    const currentId = rawId && rawId in SKILL_NODE_MAP ? rawId : selectedNodeId;
    const neighbor = getNeighborNode(currentId, event.key);
    if (!neighbor) return;
    event.preventDefault();
    handleSelectNode(neighbor, true);
  };

  const targetCategoryAnchor =
    kind === 'practices' ? selectedNode.practicesAnchor : selectedNode.foundationsAnchor;
  const SelectedIcon = NODE_ICONS[selectedNodeId];

  return (
    <section
      className={styles.stSection}
      aria-label={text.stRegionLabel}
      data-skill-tree-view="true"
      data-motion-paused={motionPaused ? 'true' : undefined}
      onKeyDown={handleSectionKeyDown}
    >
      <header className={styles.stHeader}>
        <div className={styles.stHeaderCopy}>
          <p className={styles.eyebrow}>{text.viewTree}</p>
          <h2>{text.stTitle}</h2>
          <p className={styles.stSubtitle}>{text.stSubtitle}</p>
        </div>
        <div className={styles.stOverallBadge} aria-live="polite">
          <Sparkles size={15} aria-hidden="true" />
          <span>
            {formatTemplate(text.stOverallProgress, {
              chapters: overallStats.chaptersDone,
              totalChapters: overallStats.chaptersTotal,
              labs: overallStats.labsDone,
              totalLabs: overallStats.labsTotal,
            })}
          </span>
        </div>
      </header>

      <div className={styles.stToolbar}>
        <div className={styles.stRouteGroup} role="group" aria-label={text.stRoutesLabel}>
          <span className={styles.stToolbarLabel}>{text.stRoutesLabel}</span>
          <div className={styles.stRoutePills}>
            {SKILL_PATHS.map(pathMeta => {
              const isActive = activePath === pathMeta.id;
              const stats = computePathProgress(pathMeta.id, learnedSet, exploredSet);
              const routeCopy = text.stRoutes[pathMeta.id];
              return (
                <button
                  key={pathMeta.id}
                  type="button"
                  className={`${styles.stRoutePill} ${isActive ? styles.stRoutePillActive : ''}`}
                  style={
                    {
                      '--route-accent-light': pathMeta.accentLight,
                      '--route-accent-dark': pathMeta.accentDark,
                    } as React.CSSProperties
                  }
                  aria-pressed={isActive}
                  onClick={() => handleTogglePath(pathMeta.id)}
                >
                  <span className={styles.stRouteDot} aria-hidden="true" />
                  <span>{routeCopy.title}</span>
                  <span className={styles.stRoutePct}>{stats.pct}%</span>
                </button>
              );
            })}
          </div>
        </div>
        <button
          type="button"
          className={styles.stClearBtn}
          onClick={handleClearHighlight}
          disabled={!activePath}
        >
          <RotateCcw size={14} aria-hidden="true" />
          <span>{text.stClearHighlight}</span>
        </button>
      </div>

      {activePathMeta && activePathStats && (
        <div
          className={styles.stRouteBanner}
          style={
            {
              '--route-accent-light': activePathMeta.accentLight,
              '--route-accent-dark': activePathMeta.accentDark,
            } as React.CSSProperties
          }
          role="status"
          aria-live="polite"
        >
          <div className={styles.stRouteBannerMain}>
            <strong>{text.stRoutes[activePathMeta.id].title}</strong>
            <p>{text.stRoutes[activePathMeta.id].desc}</p>
          </div>
          <div className={styles.stRouteBannerMeter}>
            <span>
              {formatTemplate(text.stRouteProgress, {
                pct: activePathStats.pct,
                done: activePathStats.done,
                total: activePathStats.total,
              })}
            </span>
            <div className={styles.stMeterTrack} aria-hidden="true">
              <div className={styles.stMeterFill} style={{width: `${activePathStats.pct}%`}} />
            </div>
          </div>
          <button
            type="button"
            className={styles.stBannerClose}
            onClick={handleClearHighlight}
            aria-label={text.stClearHighlight}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      )}

      <p className={styles.stKeyboardHint}>{text.stKeyboardHint}</p>

      <div className={styles.stWorkspace}>
        {/* Left: Desktop Blueprint DAG / Mobile 5-Stage Vertical Timeline */}
        <div className={styles.stBoardShell} onKeyDown={handleBoardKeyDown}>
          <div className={styles.stBoard} ref={boardRef}>
            {/* Dynamic cubic Bezier edge overlay (desktop only via CSS) */}
            {boardSize.width > 0 && boardSize.height > 0 && (
              <svg
                className={styles.stEdgeSvg}
                width={boardSize.width}
                height={boardSize.height}
                viewBox={`0 0 ${boardSize.width} ${boardSize.height}`}
                fill="none"
                aria-hidden="true"
              >
                <defs>
                  <marker
                    id="st-arrow-muted"
                    viewBox="0 0 10 10"
                    refX="8.5"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 1 1.5 L 8.5 5 L 1 8.5" className={styles.stArrowMuted} />
                  </marker>
                  <marker
                    id="st-arrow-active"
                    viewBox="0 0 10 10"
                    refX="8.5"
                    refY="5"
                    markerWidth="6.5"
                    markerHeight="6.5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 1 1.5 L 8.5 5 L 1 8.5" className={styles.stArrowActive} />
                  </marker>
                  <marker
                    id="st-arrow-route"
                    viewBox="0 0 10 10"
                    refX="8.5"
                    refY="5"
                    markerWidth="7"
                    markerHeight="7"
                    orient="auto-start-reverse"
                  >
                    <path d="M 1 1.5 L 8.5 5 L 1 8.5" className={styles.stArrowRoute} />
                  </marker>
                </defs>
                {edgePaths.map(({edge, d, startX, startY, endX, endY}) => {
                  const inRoute = Boolean(activePathEdges?.has(edge.id));
                  const inClosure = dependencyClosure.edgeIds.has(edge.id);
                  const state = activePathEdges
                    ? inRoute
                      ? 'route'
                      : 'dim'
                    : inClosure
                      ? 'active'
                      : edge.kind === 'cross'
                        ? 'cross-idle'
                        : 'idle';
                  const markerId =
                    state === 'route'
                      ? 'url(#st-arrow-route)'
                      : state === 'active'
                        ? 'url(#st-arrow-active)'
                        : 'url(#st-arrow-muted)';
                  return (
                    <g key={edge.id} data-edge-state={state} className={styles.stEdgeGroup}>
                      <path
                        d={d}
                        className={styles.stEdgeBase}
                        markerEnd={state === 'dim' ? undefined : markerId}
                      />
                      {(state === 'route' || state === 'active') && (
                        <>
                          <path d={d} className={styles.stEdgePulse} />
                          <circle cx={startX} cy={startY} r="3" className={styles.stPortDot} />
                          <circle cx={endX} cy={endY} r="3" className={styles.stPortDot} />
                        </>
                      )}
                    </g>
                  );
                })}
              </svg>
            )}

            {/* 5-Layer Semantic HTML Node Grid */}
            <div className={styles.stLayers}>
              {SKILL_LAYERS.map(layer => {
                const layerNodes = SKILL_NODES.filter(node => node.layer === layer);
                const stageCopy = stageLabel(layer, text);
                return (
                  <div key={layer} className={styles.stLayer} data-layer={layer}>
                    <div className={styles.stLayerRail}>
                      <span className={styles.stLayerCode}>
                        {formatTemplate(text.stStageLabel, {index: layer})}
                      </span>
                      <span className={styles.stLayerName}>{stageCopy}</span>
                    </div>
                    <div className={styles.stNodeGrid} data-layer-count={layerNodes.length}>
                      {layerNodes.map(node => {
                        const Icon = NODE_ICONS[node.id];
                        const copy = text.stNodes[node.id];
                        const prog = computeNodeProgress(node, learnedSet, exploredSet);
                        const isSelected = selectedNodeId === node.id;
                        const routeStepIndex = activePathMeta
                          ? activePathMeta.nodeIds.indexOf(node.id)
                          : -1;
                        const inRoute = routeStepIndex >= 0;
                        const isUpstream = dependencyClosure.ancestors.has(node.id);
                        const isDownstream = dependencyClosure.descendants.has(node.id);

                        const visualState = isSelected
                          ? 'selected'
                          : activePathSet
                            ? inRoute
                              ? 'route'
                              : 'dim'
                            : isUpstream
                              ? 'upstream'
                              : isDownstream
                                ? 'downstream'
                                : 'idle';

                        const gridStyle = {
                          '--node-accent-light': node.accentLight,
                          '--node-accent-dark': node.accentDark,
                          gridColumn: `${node.col + 1} / span ${node.colSpan ?? 1}`,
                        } as React.CSSProperties;

                        return (
                          <div key={node.id} className={styles.stNodeSlot} style={gridStyle}>
                            <button
                              type="button"
                              ref={el => {
                                nodeRefs.current[node.id] = el;
                              }}
                              data-skill-node-id={node.id}
                              data-node-state={visualState}
                              aria-pressed={isSelected}
                              className={styles.stNodeBtn}
                              onClick={() => handleSelectNode(node.id)}
                            >
                              <div className={styles.stNodeTop}>
                                <span className={styles.stNodeCode}>{node.code}</span>
                                {inRoute && (
                                  <span className={styles.stStepPill}>
                                    {formatTemplate(text.stStepBadge, {step: routeStepIndex + 1})}
                                  </span>
                                )}
                                <span className={styles.stNodeIcon} aria-hidden="true">
                                  <Icon size={16} />
                                </span>
                              </div>
                              <span className={styles.stNodeTitle}>{copy.title}</span>
                              <span className={styles.stNodeShort}>{copy.short}</span>
                              <div className={styles.stNodeFoot}>
                                <div className={styles.stNodeStats}>
                                  <span>
                                    {formatTemplate(text.stNodeRatioChapters, {
                                      done: prog.doneChapters,
                                      total: prog.totalChapters,
                                    })}
                                  </span>
                                  {prog.totalLabs > 0 && (
                                    <span>
                                      {formatTemplate(text.stNodeRatioLabs, {
                                        done: prog.doneLabs,
                                        total: prog.totalLabs,
                                      })}
                                    </span>
                                  )}
                                </div>
                                <div className={styles.stMiniTrack} aria-hidden="true">
                                  <div className={styles.stMiniFill} style={{width: `${prog.pct}%`}} />
                                </div>
                              </div>
                            </button>
                            {isSelected && (
                              <button
                                type="button"
                                className={styles.stMobileJumpBtn}
                                onClick={() => {
                                  const prefersReduced =
                                    typeof window !== 'undefined' &&
                                    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                                  inspectorRef.current?.scrollIntoView({
                                    behavior: motionPaused || prefersReduced ? 'auto' : 'smooth',
                                    block: 'start',
                                  });
                                }}
                              >
                                <ArrowDown size={14} aria-hidden="true" />
                                <span>{text.stJumpDetails}</span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right (Desktop) / Bottom (Mobile): Live Node Inspector Drawer */}
        <aside
          ref={inspectorRef}
          className={styles.stInspector}
          aria-label={text.stInspectorLabel}
          style={
            {
              '--node-accent-light': selectedNode.accentLight,
              '--node-accent-dark': selectedNode.accentDark,
            } as React.CSSProperties
          }
        >
          <div className={styles.stInspectorAccent} aria-hidden="true" />
          <div className={styles.stInspectorHead}>
            <div className={styles.stInspectorMetaRow}>
              <span className={styles.stNodeCode}>{selectedNode.code}</span>
              <span className={styles.stInspectorStage}>
                {stageLabel(selectedNode.layer, text)}
              </span>
              <span className={styles.stInspectorIcon} aria-hidden="true">
                <SelectedIcon size={18} />
              </span>
            </div>
            <h3>{selectedText.title}</h3>
            <p className={styles.stInspectorDesc}>{selectedText.desc}</p>
          </div>

          <div className={styles.stInspectorProgress}>
            <div className={styles.stInspectorProgressTop}>
              <span>{text.stNodeProgress}</span>
              <strong>{selectedProgress.pct}%</strong>
            </div>
            <div className={styles.stMeterTrack} aria-hidden="true">
              <div className={styles.stMeterFill} style={{width: `${selectedProgress.pct}%`}} />
            </div>
            <span className={styles.stInspectorBreakdown}>
              {formatTemplate(text.stProgressBreakdown, {
                doneChapters: selectedProgress.doneChapters,
                totalChapters: selectedProgress.totalChapters,
                doneLabs: selectedProgress.doneLabs,
                totalLabs: selectedProgress.totalLabs,
              })}
            </span>
          </div>

          <div className={styles.stDepSection}>
            <div className={styles.stDepBlock}>
              <h4>{text.stPrereqs}</h4>
              {directPrereqs.length === 0 ? (
                <p className={styles.stDepEmpty}>{text.stNoPrereqs}</p>
              ) : (
                <div className={styles.stDepPills}>
                  {directPrereqs.map(id => (
                    <button
                      key={id}
                      type="button"
                      className={styles.stDepPill}
                      onClick={() => handleSelectNode(id, true)}
                    >
                      <span>{text.stNodes[id].title}</span>
                      <ArrowRight size={13} aria-hidden="true" />
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className={styles.stDepBlock}>
              <h4>{text.stNext}</h4>
              {directNext.length === 0 ? (
                <p className={styles.stDepEmpty}>{text.stNoNext}</p>
              ) : (
                <div className={styles.stDepPills}>
                  {directNext.map(id => (
                    <button
                      key={id}
                      type="button"
                      className={styles.stDepPill}
                      onClick={() => handleSelectNode(id, true)}
                    >
                      <span>{text.stNodes[id].title}</span>
                      <ArrowUpRight size={13} aria-hidden="true" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className={styles.stListBlock}>
            <h4>{text.stCoreChapters}</h4>
            <ul className={styles.stChapterList}>
              {selectedNode.chapters.map(ch => {
                const done = learnedSet.has(ch.id);
                const chTitle = text.stChapters[ch.id] ?? ch.id;
                return (
                  <li key={ch.id}>
                    <Link
                      to={ch.to}
                      className={`${styles.stChapterLink} ${done ? styles.stChapterLinkDone : ''}`}
                    >
                      <span className={styles.stStatusIcon} aria-hidden="true">
                        {done ? <CheckCircle2 size={16} /> : <Circle size={16} />}
                      </span>
                      <span className={styles.stChapterTitle}>{chTitle}</span>
                      <span className={`${styles.stStatusTag} ${done ? styles.stStatusTagDone : ''}`}>
                        {done ? text.stChapterDone : text.stChapterTodo}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className={styles.stListBlock}>
            <h4>
              <FlaskConical size={15} aria-hidden="true" />
              <span>{text.stLinkedLabs}</span>
            </h4>
            {selectedNode.labs.length === 0 ? (
              <p className={styles.stDepEmpty}>{text.stNoLinkedLabs}</p>
            ) : (
              <ul className={styles.stLabList}>
                {selectedNode.labs.map(labId => {
                  const lab = LAB_MAP[labId];
                  const labCopy = labMessages.labs[labId];
                  if (!lab || !labCopy) return null;
                  const done = exploredSet.has(labId);
                  return (
                    <li key={labId} className={`${styles.stLabCard} ${done ? styles.stLabCardDone : ''}`}>
                      <div className={styles.stLabCardHead}>
                        <span className={styles.stStatusIcon} aria-hidden="true">
                          {done ? <CheckCircle2 size={15} /> : <Circle size={15} />}
                        </span>
                        <span className={styles.stLabTitle}>{labCopy.title}</span>
                        <span className={`${styles.stStatusTag} ${done ? styles.stStatusTagDone : ''}`}>
                          {done ? text.stLabDone : text.stLabTodo}
                        </span>
                      </div>
                      <div className={styles.stLabLinks}>
                        <Link to={lab.docHref}>
                          <span>{text.stOpenChapterLab}</span>
                          <ArrowUpRight size={13} aria-hidden="true" />
                        </Link>
                        <Link to={`/labs#lab-${labId}`}>
                          <span>{text.stOpenLabsArcade}</span>
                          <ArrowUpRight size={13} aria-hidden="true" />
                        </Link>
                        {lab.standaloneHref && (
                          <Link to={lab.standaloneHref}>
                            <span>{text.stOpenStandalone}</span>
                            <ArrowUpRight size={13} aria-hidden="true" />
                          </Link>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className={styles.stInspectorFoot}>
            <button
              type="button"
              className={styles.stCategoryJump}
              onClick={() => onJumpToCategory(targetCategoryAnchor)}
            >
              <Layers size={15} aria-hidden="true" />
              <span>{text.stViewCategoryCards}</span>
              <ArrowRight size={15} aria-hidden="true" />
            </button>
            <p className={styles.stSyncHint}>{text.stSyncHint}</p>
          </div>
        </aside>
      </div>
    </section>
  );
}
