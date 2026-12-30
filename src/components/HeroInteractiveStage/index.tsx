import {translate} from '@docusaurus/Translate';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import Link from '@docusaurus/Link';
import useBaseUrl from '@docusaurus/useBaseUrl';
import {
  Activity,
  ArrowUpRight,
  Crosshair,
  Pause,
  Play,
  RotateCcw,
  Shield,
  ShieldOff,
  Trophy,
  Video,
} from 'lucide-react';
import g1PushGif from '@site/docs/practices/humanoid/unitree-g1/figs/unitree-g1-push.gif';
import microduckWalkGif from '@site/docs/practices/amd/microduck-rl/figs/microduck-amd-r9700-model750.gif';
import actSuccessGif from '@site/docs/practices/vla/act/figs/act_50k_success.gif';
import {
  ARM_GOALS,
  DEFAULT_ARM_CONFIG,
  FALL_TILT_RAD,
  LIPM_ROBOTS,
  applyLipmImpulse,
  clamp,
  createInitialArmState,
  createInitialLipmState,
  effectiveRadius,
  evaluateArmState,
  getSwingFootPose,
  lipmOmega0,
  simulateLipmToOutcome,
  snapArmToTarget,
  stepArmSimulation,
  stepLipmStage,
  type ArmSimState,
  type LipmRobotId,
  type LipmStageState,
  type Vec2,
} from './physics';
import styles from './styles.module.css';

// Fixed SVG viewBox coordinates
const SVG_W = 600;
const SVG_H = 370;

// Arm SVG coordinate transform (right-handed math frame: +x right, +y up)
const ARM_SCALE = 260;
const ARM_ORIGIN_X = 112;
const ARM_ORIGIN_Y = 232;

const armToSvg = (p: Vec2): Vec2 => ({
  x: ARM_ORIGIN_X + p.x * ARM_SCALE,
  y: ARM_ORIGIN_Y - p.y * ARM_SCALE,
});

const svgToArm = (sx: number, sy: number): Vec2 => ({
  x: (sx - ARM_ORIGIN_X) / ARM_SCALE,
  y: (ARM_ORIGIN_Y - sy) / ARM_SCALE,
});

// LIPM SVG coordinate transform
const LIPM_GROUND_Y = 296;
const LIPM_ROBOT_X_CENTER = 290;

const lipmScale = (robotId: LipmRobotId): number =>
  robotId === 'g1_scale' ? 245 : 1420;

/**
 * Estimates SVG pill width across CJK and ASCII glyphs so dynamic status chips
 * never clip or collide in Chinese, English, or Italian.
 */
function estimateSvgPillWidth(label: string, fontSize = 11): number {
  let width = 0;
  for (const ch of label) {
    const code = ch.charCodeAt(0);
    width += code > 0x2e7f ? fontSize * 1.12 : fontSize * 0.66;
  }
  return Math.max(76, Math.ceil(width + 24));
}

function fmtSigned(v: number, digits = 2): string {
  const fixed = v.toFixed(digits);
  return v >= 0 && fixed !== '-0.00' && fixed !== '-0.0' ? `+${fixed}` : fixed;
}

function fmtDeg(rad: number): string {
  const deg = (rad * 180) / Math.PI;
  const fixed = deg.toFixed(0);
  return `${deg >= 0 && fixed !== '-0' ? '+' : ''}${fixed}°`;
}

type StageMode = 'ik' | 'lipm' | 'sim';

const MODE_ORDER: readonly StageMode[] = ['ik', 'lipm', 'sim'];

export default function HeroInteractiveStage(): React.JSX.Element {
  const g1Poster = useBaseUrl('/img/unitree-g1-poster.webp');
  const microduckPoster = useBaseUrl('/img/microduck-poster.webp');
  const actPoster = useBaseUrl('/img/act-poster.webp');

  const [mode, setMode] = useState<StageMode>('ik');
  const [reducedMotion, setReducedMotion] = useState(false);

  // Mode 0: 2-Link IK + CBF state
  const [cbfEnabled, setCbfEnabled] = useState(true);
  const [armState, setArmState] = useState<ArmSimState>(() => createInitialArmState());
  const [armDragging, setArmDragging] = useState(false);
  const armStateRef = useRef<ArmSimState>(armState);
  const armTargetRef = useRef<Vec2>(armState.target);
  const armSvgRef = useRef<SVGSVGElement | null>(null);
  const armDraggingRef = useRef(false);
  const armActiveRef = useRef(false);

  // Mode 1: LIPM + Capture Point state
  const [robotId, setRobotId] = useState<LipmRobotId>('g1_scale');
  const [autoStep, setAutoStep] = useState(true);
  const [lipmState, setLipmState] = useState<LipmStageState>(() => createInitialLipmState('g1_scale'));
  const [lipmDrag, setLipmDrag] = useState<{startX: number; startY: number; curX: number; curY: number} | null>(null);
  const lipmSvgRef = useRef<SVGSVGElement | null>(null);

  // Mode 2: Real 3D simulation preview state
  const [simIndex, setSimIndex] = useState(0);
  const [simPaused, setSimPaused] = useState(false);

  const modeTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const simBtnRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // Sync prefers-reduced-motion strictly inside useEffect for SSR safety.
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      setReducedMotion(mq.matches);
      if (mq.matches) {
        setSimPaused(true);
      }
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Animation loop for Mode 0 (only runs while arm is actively moving toward target).
  useEffect(() => {
    if (mode !== 'ik' || reducedMotion) return;
    if (!armActiveRef.current && !armDraggingRef.current) return;

    let rafId = 0;
    let lastTs = 0;
    const tick = (ts: number) => {
      if (lastTs === 0) lastTs = ts;
      const dt = Math.min(0.03, Math.max(0.008, (ts - lastTs) / 1000));
      lastTs = ts;

      const prev = armStateRef.current;
      const res = stepArmSimulation(prev, armTargetRef.current, cbfEnabled, dt, ts, DEFAULT_ARM_CONFIG);
      armStateRef.current = res.state;
      setArmState(res.state);

      const moved = Math.hypot(res.ik.ee.x - prev.ee.x, res.ik.ee.y - prev.ee.y);
      const rem = Math.hypot(res.state.target.x - res.ik.ee.x, res.state.target.y - res.ik.ee.y);
      const shouldContinue =
        armDraggingRef.current || (rem > 0.004 && moved > 0.0006);

      if (shouldContinue) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        armActiveRef.current = false;
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [mode, cbfEnabled, reducedMotion, armDragging]);

  // Animation loop for Mode 1 (runs only when LIPM robot is disturbed or settling).
  useEffect(() => {
    if (mode !== 'lipm' || reducedMotion || lipmState.settled) return;

    let rafId = 0;
    let lastTs = 0;
    const tick = (ts: number) => {
      if (lastTs === 0) lastTs = ts;
      const elapsed = Math.min(0.024, Math.max(0.004, (ts - lastTs) / 1000));
      lastTs = ts;

      setLipmState(prev => {
        // Sub-step at 5 ms for clean ZOH precision on fast MicroDuck dynamics.
        let s = prev;
        const subSteps = Math.max(1, Math.ceil(elapsed / 0.005));
        const subDt = elapsed / subSteps;
        for (let i = 0; i < subSteps; i++) {
          s = stepLipmStage(s, subDt, autoStep);
          if (s.fallen) break;
        }
        return s;
      });

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [mode, autoStep, reducedMotion, lipmState.settled]);

  const toSvgCoords = useCallback((svg: SVGSVGElement | null, clientX: number, clientY: number): Vec2 | null => {
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * SVG_W,
      y: ((clientY - rect.top) / rect.height) * SVG_H,
    };
  }, []);

  // Mode 0 pointer handlers
  const updateArmPointer = useCallback(
    (clientX: number, clientY: number) => {
      const svgPt = toSvgCoords(armSvgRef.current, clientX, clientY);
      if (!svgPt) return;
      const worldPt = svgToArm(svgPt.x, svgPt.y);
      armTargetRef.current = worldPt;
      if (reducedMotion) {
        const next = snapArmToTarget(armStateRef.current, worldPt, cbfEnabled, Date.now(), DEFAULT_ARM_CONFIG).state;
        armStateRef.current = next;
        setArmState(next);
      } else {
        armActiveRef.current = true;
        const next = stepArmSimulation(armStateRef.current, worldPt, cbfEnabled, 1 / 60, performance.now(), DEFAULT_ARM_CONFIG).state;
        armStateRef.current = next;
        setArmState(next);
      }
    },
    [cbfEnabled, reducedMotion, toSvgCoords],
  );

  const handleArmPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    armDraggingRef.current = true;
    armActiveRef.current = true;
    setArmDragging(true);
    updateArmPointer(e.clientX, e.clientY);
  };

  const handleArmPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!armDraggingRef.current) return;
    updateArmPointer(e.clientX, e.clientY);
  };

  const handleArmPointerEnd = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    armDraggingRef.current = false;
    setArmDragging(false);
  };

  const handleArmKeyDown = (e: React.KeyboardEvent<SVGSVGElement>) => {
    const step = e.shiftKey ? 0.1 : 0.045;
    let dx = 0;
    let dy = 0;
    if (e.key === 'ArrowRight') dx = step;
    else if (e.key === 'ArrowLeft') dx = -step;
    else if (e.key === 'ArrowUp') dy = step;
    else if (e.key === 'ArrowDown') dy = -step;
    else if (e.key === 'r' || e.key === 'R') {
      e.preventDefault();
      handleArmReset();
      return;
    } else {
      return;
    }
    e.preventDefault();
    const nextTarget: Vec2 = {x: armTargetRef.current.x + dx, y: armTargetRef.current.y + dy};
    armTargetRef.current = nextTarget;
    const next = snapArmToTarget(armStateRef.current, nextTarget, cbfEnabled, Date.now(), DEFAULT_ARM_CONFIG).state;
    armStateRef.current = next;
    setArmState(next);
  };

  const handleArmReset = () => {
    const initial = createInitialArmState();
    armStateRef.current = initial;
    armTargetRef.current = initial.target;
    armActiveRef.current = false;
    setArmState(initial);
  };

  const handleToggleCbf = () => {
    const next = !cbfEnabled;
    setCbfEnabled(next);
    if (next) {
      // Immediately project out if arm was sitting inside the obstacle.
      const projected = evaluateArmState(armStateRef.current, true, DEFAULT_ARM_CONFIG).state;
      armStateRef.current = projected;
      setArmState(projected);
    }
  };

  // Mode 1 pointer & push handlers
  const triggerLipmPush = useCallback(
    (dv: number) => {
      if (reducedMotion) {
        setLipmState(prev => simulateLipmToOutcome(prev, dv, autoStep));
      } else {
        setLipmState(prev => applyLipmImpulse(prev, dv));
      }
    },
    [autoStep, reducedMotion],
  );

  const handleLipmReset = useCallback(() => {
    setLipmDrag(null);
    setLipmState(createInitialLipmState(robotId));
  }, [robotId]);

  const handleRobotSwitch = (nextId: LipmRobotId) => {
    setRobotId(nextId);
    setLipmDrag(null);
    setLipmState(createInitialLipmState(nextId));
  };

  const handleLipmPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = toSvgCoords(lipmSvgRef.current, e.clientX, e.clientY);
    if (!pt) return;
    if (lipmState.fallen) {
      handleLipmReset();
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    setLipmDrag({startX: pt.x, startY: pt.y, curX: pt.x, curY: pt.y});
  };

  const handleLipmPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!lipmDrag) return;
    const pt = toSvgCoords(lipmSvgRef.current, e.clientX, e.clientY);
    if (!pt) return;
    setLipmDrag(prev => (prev ? {...prev, curX: pt.x, curY: pt.y} : null));
  };

  const handleLipmPointerEnd = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (!lipmDrag) return;
    const dxPx = lipmDrag.curX - lipmDrag.startX;
    setLipmDrag(null);
    const params = LIPM_ROBOTS[robotId];
    // Convert horizontal drag (px) smoothly into sagittal Δv (m/s); quick tap applies gentle forward push.
    const dv =
      Math.abs(dxPx) < 10
        ? params.stepPushDv
        : clamp((dxPx / 150) * params.maxPushDv, -params.maxPushDv, params.maxPushDv);
    triggerLipmPush(dv);
  };

  const handleLipmKeyDown = (e: React.KeyboardEvent<SVGSVGElement>) => {
    const params = LIPM_ROBOTS[robotId];
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      triggerLipmPush(e.shiftKey ? params.hardPushDv : params.stepPushDv);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      triggerLipmPush(e.shiftKey ? -params.hardPushDv : params.backPushDv);
    } else if (e.key === 'Enter' || e.key === 'r' || e.key === 'R') {
      e.preventDefault();
      handleLipmReset();
    }
  };

  // Mode tab keyboard navigation (WAI-ARIA Tabs)
  const handleModeKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % MODE_ORDER.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + MODE_ORDER.length) % MODE_ORDER.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = MODE_ORDER.length - 1;
    if (nextIdx === null) return;
    e.preventDefault();
    setMode(MODE_ORDER[nextIdx]);
    modeTabRefs.current[nextIdx]?.focus();
  };

  // Mode 2 simulation picker
  const showcase = [
    {
      id: 'g1',
      tab: translate({id: 'home.stage.g1Tab', message: 'Unitree G1 人形'}),
      badge: translate({id: 'home.stage.g1Badge', message: '50 Hz LSTM · 浏览器可玩'}),
      caption: translate({id: 'home.stage.g1Caption', message: '12-DoF 双足行走与 0.55 m/s 侧向推撞恢复'}),
      action: translate({id: 'home.stage.g1Action', message: '去在线仿真操控'}),
      to: '/simulation',
      gif: g1PushGif,
      poster: g1Poster,
      alt: translate({id: 'home.stage.g1Alt', message: 'Unitree G1 人形机器人在 MuJoCo 仿真中抵抗侧向推撞'}),
    },
    {
      id: 'microduck',
      tab: translate({id: 'home.stage.duckTab', message: 'MicroDuck 双足'}),
      badge: translate({id: 'home.stage.duckBadge', message: 'PPO · ROCm / CUDA'}),
      caption: translate({id: 'home.stage.duckCaption', message: 'MuJoCo Warp 并行强化学习与 12 步跳墙课程'}),
      action: translate({id: 'home.stage.duckAction', message: '进入实战教程'}),
      to: '/docs/practices/humanoid/microduck-rl',
      gif: microduckWalkGif,
      poster: microduckPoster,
      alt: translate({id: 'home.stage.duckAlt', message: 'MicroDuck 双足机器人在仿真中稳定行走'}),
    },
    {
      id: 'act',
      tab: translate({id: 'home.stage.actTab', message: 'ACT 双臂操作'}),
      badge: translate({id: 'home.stage.actBadge', message: 'ALOHA · 模仿学习'}),
      caption: translate({id: 'home.stage.actCaption', message: '动作分块策略复现与 MuJoCo 闭环评测'}),
      action: translate({id: 'home.stage.actAction', message: '查看双臂教程'}),
      to: '/docs/practices/vla/act',
      gif: actSuccessGif,
      poster: actPoster,
      alt: translate({id: 'home.stage.actAlt', message: 'ACT 双臂机器人在 ALOHA 仿真中完成方块交接'}),
    },
  ];

  const handleSimKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % showcase.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + showcase.length) % showcase.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = showcase.length - 1;
    if (nextIdx === null) return;
    e.preventDefault();
    setSimIndex(nextIdx);
    simBtnRefs.current[nextIdx]?.focus();
  };

  // Precompute Mode 0 geometry
  const armEval = evaluateArmState(armState, cbfEnabled, DEFAULT_ARM_CONFIG);
  const baseSvg = armToSvg({x: 0, y: 0});
  const elbowSvg = armToSvg(armEval.ik.elbow);
  const eeSvg = armToSvg(armEval.ik.ee);
  const targetSvg = armToSvg(armEval.state.target);
  const obsSvg = armToSvg(DEFAULT_ARM_CONFIG.obstacleCenter);
  const obsRPx = DEFAULT_ARM_CONFIG.obstacleRadius * ARM_SCALE;
  const obsEffRPx = effectiveRadius(DEFAULT_ARM_CONFIG) * ARM_SCALE;
  const currentGoal = ARM_GOALS[armState.goalIndex % ARM_GOALS.length];
  const goalSvg = armToSvg(currentGoal);
  const trailPoints = armState.trail.map(pt => {
    const sp = armToSvg(pt);
    return `${sp.x.toFixed(1)},${sp.y.toFixed(1)}`;
  }).join(' ');
  const armStatusCode = armEval.status;
  const armStatusPillW = estimateSvgPillWidth(armStatusCode, 11);
  const armStatusPillX = SVG_W - armStatusPillW - 14;
  const armStatusPillClass =
    armStatusCode === 'COLLISION'
      ? styles.svgStatusPillDanger
      : armStatusCode === 'SAFE_FILTERED'
        ? styles.svgStatusPillWarn
        : styles.svgStatusPillSafe;
  const armStatusTextClass =
    armStatusCode === 'COLLISION'
      ? styles.svgStatusTextDanger
      : armStatusCode === 'SAFE_FILTERED'
        ? styles.svgStatusTextWarn
        : styles.svgStatusTextSafe;

  // Precompute Mode 1 geometry
  const lipmParams = LIPM_ROBOTS[robotId];
  const lipmOmega = lipmOmega0(lipmParams);
  const lScale = lipmScale(robotId);
  const lipmToX = (wx: number) => LIPM_ROBOT_X_CENTER + (wx - lipmState.cameraX) * lScale;
  const comX = lipmToX(lipmState.x);
  const comY = LIPM_GROUND_Y - lipmParams.zC * lScale * Math.cos(lipmState.thetaRad);
  const stanceSvgX = lipmToX(lipmState.stanceFootX);
  const swingPose = getSwingFootPose(lipmState);
  const swingSvgX = lipmToX(swingPose.x);
  const swingSvgY = LIPM_GROUND_Y - swingPose.z * lScale;
  const copSvgX = lipmToX(lipmState.copX);
  const xiSvgX = clamp(lipmToX(lipmState.xiX), 18, SVG_W - 18);
  const xiOutside =
    lipmState.xiX < lipmState.stanceFootX + lipmParams.footXMin ||
    lipmState.xiX > lipmState.stanceFootX + lipmParams.footXMax;
  const supXMin = lipmToX(lipmState.stanceFootX + lipmParams.footXMin);
  const supXMax = lipmToX(lipmState.stanceFootX + lipmParams.footXMax);
  const fallFanR = robotId === 'g1_scale' ? 92 : 76;
  const fallFanDx = Math.sin(FALL_TILT_RAD) * fallFanR;
  const fallFanDy = Math.cos(FALL_TILT_RAD) * fallFanR;

  // Ground tick spacing adapts to robot scale
  const tickStepM = robotId === 'g1_scale' ? 0.25 : 0.05;
  const minWorldX = lipmState.cameraX - (LIPM_ROBOT_X_CENTER + 40) / lScale;
  const maxWorldX = lipmState.cameraX + (SVG_W - LIPM_ROBOT_X_CENTER + 40) / lScale;
  const firstTick = Math.floor(minWorldX / tickStepM) * tickStepM;
  const ticks: number[] = [];
  for (let tx = firstTick; tx <= maxWorldX; tx += tickStepM) {
    ticks.push(Number(tx.toFixed(4)));
  }

  // Stylized knee/torso offsets relative to stance foot
  const hipX = (stanceSvgX + comX) * 0.52;
  const hipY = (LIPM_GROUND_Y + comY) * 0.5 + (robotId === 'g1_scale' ? 2 : -2);
  const torsoAngleDeg = (lipmState.thetaRad * 180) / Math.PI;
  const fallBodyExtra = lipmState.fallen ? lipmState.fallDirection * 24 : 0;

  const lipmStatusLabel =
    lipmState.status === 'FALLEN'
      ? translate({id: 'heroStage.lipm.statusFallen', message: '跌倒（|θ|>45°）'})
      : lipmState.status === 'STEPPING'
        ? translate({id: 'heroStage.lipm.statusStepping', message: '迈步救回'})
        : translate({id: 'heroStage.lipm.statusBalanced', message: '稳定平衡'});
  const lipmPillW = estimateSvgPillWidth(lipmStatusLabel, 11);
  const lipmPillX = SVG_W - lipmPillW - 14;
  const lipmPillClass =
    lipmState.status === 'FALLEN'
      ? styles.svgStatusPillDanger
      : lipmState.status === 'STEPPING'
        ? styles.svgStatusPillWarn
        : styles.svgStatusPillSafe;
  const lipmTextClass =
    lipmState.status === 'FALLEN'
      ? styles.svgStatusTextDanger
      : lipmState.status === 'STEPPING'
        ? styles.svgStatusTextWarn
        : styles.svgStatusTextSafe;

  const dragPreviewDv = lipmDrag
    ? clamp(((lipmDrag.curX - lipmDrag.startX) / 150) * lipmParams.maxPushDv, -lipmParams.maxPushDv, lipmParams.maxPushDv)
    : 0;
  const showGhostPush = lipmState.lastPushAgeS < 0.85 && Math.abs(lipmState.lastPushDv) > 0.05;
  const ghostLen = clamp((lipmState.lastPushDv / lipmParams.maxPushDv) * 120, -120, 120);

  const currentSim = showcase[simIndex];
  const activeTabId = `hero-stage-tab-${mode}`;

  return (
    <div className={styles.console}>
      <div className={styles.consoleHeader}>
        <div
          className={styles.modeTabs}
          role="tablist"
          aria-label={translate({id: 'heroStage.tablistAria', message: '切换首屏交互体验模式'})}
        >
          <button
            ref={el => { modeTabRefs.current[0] = el; }}
            id="hero-stage-tab-ik"
            type="button"
            role="tab"
            aria-selected={mode === 'ik'}
            aria-controls="hero-stage-panel"
            tabIndex={mode === 'ik' ? 0 : -1}
            className={mode === 'ik' ? styles.modeTabActive : styles.modeTab}
            onClick={() => setMode('ik')}
            onKeyDown={e => handleModeKeyDown(e, 0)}
          >
            <Crosshair size={14} aria-hidden="true" />
            <span>{translate({id: 'heroStage.tab.ik', message: '拖动抓目标'})}</span>
          </button>
          <button
            ref={el => { modeTabRefs.current[1] = el; }}
            id="hero-stage-tab-lipm"
            type="button"
            role="tab"
            aria-selected={mode === 'lipm'}
            aria-controls="hero-stage-panel"
            tabIndex={mode === 'lipm' ? 0 : -1}
            className={mode === 'lipm' ? styles.modeTabActive : styles.modeTab}
            onClick={() => setMode('lipm')}
            onKeyDown={e => handleModeKeyDown(e, 1)}
          >
            <Activity size={14} aria-hidden="true" />
            <span>{translate({id: 'heroStage.tab.lipm', message: '推一下人形'})}</span>
          </button>
          <button
            ref={el => { modeTabRefs.current[2] = el; }}
            id="hero-stage-tab-sim"
            type="button"
            role="tab"
            aria-selected={mode === 'sim'}
            aria-controls="hero-stage-panel"
            tabIndex={mode === 'sim' ? 0 : -1}
            className={mode === 'sim' ? styles.modeTabActive : styles.modeTab}
            onClick={() => setMode('sim')}
            onKeyDown={e => handleModeKeyDown(e, 2)}
          >
            <Video size={14} aria-hidden="true" />
            <span>{translate({id: 'heroStage.tab.sim', message: '3D 仿真预览'})}</span>
          </button>
        </div>

        <span className={styles.livePill}>
          <span className={styles.liveDot} aria-hidden="true" />
          {mode === 'sim'
            ? translate({id: 'heroStage.modeShowcase', message: 'MuJoCo 实景回放'})
            : translate({id: 'heroStage.modeLive', message: '纯 CPU 实时物理'})}
        </span>
      </div>

      <div
        id="hero-stage-panel"
        role="tabpanel"
        aria-labelledby={activeTabId}
        className={styles.panelBody}
      >
        {mode === 'ik' && (
          <>
            <div className={styles.canvasWrap}>
              <svg
                ref={armSvgRef}
                viewBox={`0 0 ${SVG_W} ${SVG_H}`}
                role="group"
                tabIndex={0}
                aria-label={translate({
                  id: 'heroStage.ik.svgAria',
                  message: '可交互平面双连杆机械臂与 CBF 安全围栏画布，拖动指针或使用方向键移动目标点',
                })}
                className={`${styles.svgStage} ${armDragging ? styles.svgStageDragging : ''}`}
                onPointerDown={handleArmPointerDown}
                onPointerMove={handleArmPointerMove}
                onPointerUp={handleArmPointerEnd}
                onPointerCancel={handleArmPointerEnd}
                onKeyDown={handleArmKeyDown}
              >
                <defs>
                  <pattern id="hero-ik-grid" width="32" height="32" patternUnits="userSpaceOnUse">
                    <path d="M 32 0 L 0 0 0 32" fill="none" className={styles.svgGridLine} />
                  </pattern>
                  <pattern
                    id="hero-ik-hazard-hatch"
                    width="12"
                    height="12"
                    patternUnits="userSpaceOnUse"
                    patternTransform="rotate(45)"
                  >
                    <rect width="12" height="12" fill="var(--stage-danger-bg)" />
                    <line x1="0" y1="0" x2="0" y2="12" className={styles.svgHazardHatchLine} />
                  </pattern>
                </defs>

                <rect width={SVG_W} height={SVG_H} fill="url(#hero-ik-grid)" />

                {/* Reachable workspace annulus */}
                <circle
                  cx={baseSvg.x}
                  cy={baseSvg.y}
                  r={DEFAULT_ARM_CONFIG.maxReach * ARM_SCALE}
                  className={styles.svgReachRing}
                />
                <circle
                  cx={baseSvg.x}
                  cy={baseSvg.y}
                  r={DEFAULT_ARM_CONFIG.minReach * ARM_SCALE}
                  className={styles.svgReachRing}
                />

                {/* Cross axes centered at robot base */}
                <line x1={baseSvg.x} y1="18" x2={baseSvg.x} y2={SVG_H - 18} className={styles.svgAxisLine} />
                <line x1="18" y1={baseSvg.y} x2={SVG_W - 18} y2={baseSvg.y} className={styles.svgAxisLine} />

                {/* CBF forbidden obstacle & margin ring */}
                <g>
                  <circle
                    cx={obsSvg.x}
                    cy={obsSvg.y}
                    r={obsEffRPx}
                    className={cbfEnabled ? styles.svgHazardMargin : styles.svgHazardOff}
                  />
                  <circle
                    cx={obsSvg.x}
                    cy={obsSvg.y}
                    r={obsRPx}
                    fill={cbfEnabled ? 'url(#hero-ik-hazard-hatch)' : 'var(--stage-floor)'}
                    className={cbfEnabled ? styles.svgHazardFill : styles.svgHazardOff}
                  />
                  <text
                    x={obsSvg.x}
                    y={obsSvg.y + 4}
                    textAnchor="middle"
                    className={cbfEnabled ? styles.svgHazardLabel : styles.svgMutedLabel}
                  >
                    {cbfEnabled ? 'CBF' : 'OFF'}
                  </text>
                  <text
                    x={obsSvg.x}
                    y={obsSvg.y + obsEffRPx + 15}
                    textAnchor="middle"
                    className={styles.svgMutedLabel}
                  >
                    R+m = 0.22 m
                  </text>
                </g>

                {/* End-effector trajectory trail */}
                {armState.trail.length > 1 && (
                  <polyline points={trailPoints} className={styles.svgTrail} />
                )}

                {/* Collectible goal ring */}
                <g>
                  <circle cx={goalSvg.x} cy={goalSvg.y} r="18" className={styles.svgGoalPulse} />
                  <circle cx={goalSvg.x} cy={goalSvg.y} r="16" className={styles.svgGoalOuter} />
                  <circle cx={goalSvg.x} cy={goalSvg.y} r="5.5" className={styles.svgGoalCore} />
                  <text
                    x={goalSvg.x}
                    y={goalSvg.y < 85 ? goalSvg.y + 30 : goalSvg.y - 23}
                    textAnchor="middle"
                    className={styles.svgMutedLabel}
                  >
                    {translate({id: 'heroStage.ik.legendGoal', message: '目标'})}
                  </text>
                </g>

                {/* Ghost target line when CBF deflects end-effector */}
                {Math.hypot(targetSvg.x - eeSvg.x, targetSvg.y - eeSvg.y) > 5 && (
                  <line
                    x1={eeSvg.x}
                    y1={eeSvg.y}
                    x2={targetSvg.x}
                    y2={targetSvg.y}
                    className={styles.svgGhostLine}
                  />
                )}

                {/* Planar 2-link arm */}
                <g>
                  <line x1={baseSvg.x + 3} y1={baseSvg.y + 5} x2={elbowSvg.x + 3} y2={elbowSvg.y + 5} className={styles.svgArmShadow} />
                  <line x1={elbowSvg.x + 3} y1={elbowSvg.y + 5} x2={eeSvg.x + 3} y2={eeSvg.y + 5} className={styles.svgArmShadow} />

                  <line x1={baseSvg.x} y1={baseSvg.y} x2={elbowSvg.x} y2={elbowSvg.y} className={styles.svgArmLinkOutline} />
                  <line x1={baseSvg.x} y1={baseSvg.y} x2={elbowSvg.x} y2={elbowSvg.y} className={styles.svgArmLinkBody} />
                  <line x1={baseSvg.x} y1={baseSvg.y} x2={elbowSvg.x} y2={elbowSvg.y} className={styles.svgArmLinkSpine} />

                  <line x1={elbowSvg.x} y1={elbowSvg.y} x2={eeSvg.x} y2={eeSvg.y} className={styles.svgArmLinkOutline} />
                  <line x1={elbowSvg.x} y1={elbowSvg.y} x2={eeSvg.x} y2={eeSvg.y} className={styles.svgArmLinkBody} />
                  <line x1={elbowSvg.x} y1={elbowSvg.y} x2={eeSvg.x} y2={eeSvg.y} className={styles.svgArmLinkSpine} />

                  <rect x={baseSvg.x - 16} y={baseSvg.y - 16} width="32" height="32" rx="9" className={styles.svgArmBase} />
                  <circle cx={baseSvg.x} cy={baseSvg.y} r="7" className={styles.svgJointHub} />
                  <circle cx={elbowSvg.x} cy={elbowSvg.y} r="7.5" className={styles.svgJointHub} />
                  <circle
                    cx={eeSvg.x}
                    cy={eeSvg.y}
                    r="9.5"
                    className={armStatusCode === 'COLLISION' ? styles.svgGripperCollision : styles.svgGripper}
                  />
                </g>

                {/* User desired phantom target handle */}
                <g>
                  <circle cx={targetSvg.x} cy={targetSvg.y} r="13" className={styles.svgTargetRing} />
                  <line x1={targetSvg.x - 6} y1={targetSvg.y} x2={targetSvg.x + 6} y2={targetSvg.y} className={styles.svgTargetCross} />
                  <line x1={targetSvg.x} y1={targetSvg.y - 6} x2={targetSvg.x} y2={targetSvg.y + 6} className={styles.svgTargetCross} />
                </g>

                {/* Corner status pill (width-estimated & clamped inside viewBox) */}
                <g>
                  <rect
                    x={armStatusPillX}
                    y="14"
                    width={armStatusPillW}
                    height="24"
                    rx="12"
                    className={armStatusPillClass}
                  />
                  <text
                    x={armStatusPillX + armStatusPillW * 0.5}
                    y="30"
                    textAnchor="middle"
                    className={armStatusTextClass}
                  >
                    {armStatusCode}
                  </text>
                </g>

                {/* Coordinate label */}
                <text x="16" y="30" className={styles.svgMutedLabel}>
                  L1=0.62 m · L2=0.50 m
                </text>
              </svg>

              <div className={styles.canvasFooter}>
                <span className={styles.canvasHintChip}>
                  {translate({id: 'heroStage.ik.hint', message: '拖动圆点绕过禁区抓绿环'})}
                </span>
                <span className={styles.scoreChip}>
                  <Trophy size={13} aria-hidden="true" />
                  {translate({id: 'heroStage.ik.score', message: '目标命中'})}: {armState.score}
                </span>
              </div>
            </div>

            <div className={styles.controlsBar}>
              <div className={styles.controlGroup}>
                <button
                  type="button"
                  aria-pressed={cbfEnabled}
                  className={cbfEnabled ? styles.ctrlBtnActive : styles.ctrlBtnDanger}
                  onClick={handleToggleCbf}
                >
                  {cbfEnabled ? <Shield size={14} aria-hidden="true" /> : <ShieldOff size={14} aria-hidden="true" />}
                  {cbfEnabled
                    ? translate({id: 'heroStage.ik.cbfOn', message: 'CBF 围栏：开'})
                    : translate({id: 'heroStage.ik.cbfOff', message: 'CBF 围栏：关'})}
                </button>
                <button type="button" className={styles.ctrlBtn} onClick={handleArmReset}>
                  <RotateCcw size={14} aria-hidden="true" />
                  {translate({id: 'heroStage.ik.reset', message: '重置'})}
                </button>
              </div>
              <Link className={styles.deepLink} to="/docs/practices/robot-arm/cbf-safety-filter-sandbox">
                {translate({id: 'heroStage.ik.deepLink', message: '打开 CBF-QP 完整实验'})}
                <ArrowUpRight size={14} aria-hidden="true" />
              </Link>
            </div>

            <div className={styles.telemetryGrid}>
              <div className={styles.telemetryCell}>
                <span className={styles.telemetryLabel}>
                  {translate({id: 'heroStage.ik.metricH', message: '屏障函数 h(x)'})}
                </span>
                <span className={`${styles.telemetryValue} ${armEval.barrierValue < 0 ? styles.valDanger : styles.valSafe}`}>
                  {fmtSigned(armEval.barrierValue, 3)}
                </span>
              </div>
              <div className={styles.telemetryCell}>
                <span className={styles.telemetryLabel}>
                  {translate({id: 'heroStage.ik.metricDist', message: '围栏距离'})}
                </span>
                <span className={`${styles.telemetryValue} ${armEval.fenceDistance < 0 ? styles.valDanger : ''}`}>
                  {fmtSigned(armEval.fenceDistance, 2)} m
                </span>
              </div>
              <div className={styles.telemetryCell}>
                <span className={styles.telemetryLabel}>
                  {translate({id: 'heroStage.ik.metricJoints', message: '关节角 θ₁ / θ₂'})}
                </span>
                <span className={styles.telemetryValue}>
                  {fmtDeg(armEval.ik.theta1)} / {fmtDeg(armEval.ik.theta2)}
                </span>
              </div>
              <div className={styles.telemetryCell}>
                <span className={styles.telemetryLabel}>
                  {translate({id: 'heroStage.ik.metricStatus', message: '安全状态'})}
                </span>
                <span
                  className={`${styles.telemetryValue} ${
                    armStatusCode === 'COLLISION'
                      ? styles.valDanger
                      : armStatusCode === 'SAFE_FILTERED'
                        ? styles.valWarn
                        : styles.valSafe
                  }`}
                >
                  {armStatusCode === 'COLLISION'
                    ? translate({id: 'heroStage.ik.statusCollision', message: '侵入禁区'})
                    : armStatusCode === 'SAFE_FILTERED'
                      ? translate({id: 'heroStage.ik.statusFiltered', message: '围栏弹回'})
                      : translate({id: 'heroStage.ik.statusNominal', message: '安全直达'})}
                </span>
              </div>
            </div>

            <p className={styles.footnote}>
              {translate({
                id: 'heroStage.ik.note',
                message: '教学简化模型：平面 2 连杆解析 IK + 2D 速度级单圆 CBF 闭式投影，非完整动力学或认证安全控制器。',
              })}
            </p>
          </>
        )}

        {mode === 'lipm' && (
          <>
            <div className={styles.canvasWrap}>
              <svg
                ref={lipmSvgRef}
                viewBox={`0 0 ${SVG_W} ${SVG_H}`}
                role="group"
                tabIndex={0}
                aria-label={translate({
                  id: 'heroStage.lipm.svgAria',
                  message: '可交互 LIPM 双足平衡与捕获点画布，拖出施力箭头或使用左右方向键推撞机器人',
                })}
                className={`${styles.svgStage} ${lipmDrag ? styles.svgStageDragging : ''}`}
                onPointerDown={handleLipmPointerDown}
                onPointerMove={handleLipmPointerMove}
                onPointerUp={handleLipmPointerEnd}
                onPointerCancel={handleLipmPointerEnd}
                onKeyDown={handleLipmKeyDown}
              >
                <defs>
                  <pattern id="hero-lipm-grid" width="32" height="32" patternUnits="userSpaceOnUse">
                    <path d="M 32 0 L 0 0 0 32" fill="none" className={styles.svgGridLine} />
                  </pattern>
                  <marker
                    id="hero-lipm-arrow"
                    markerWidth="8"
                    markerHeight="8"
                    refX="6"
                    refY="4"
                    orient="auto"
                  >
                    <path d="M0,0 L8,4 L0,8 Z" className={styles.svgArrowHeadDanger} />
                  </marker>
                  <marker
                    id="hero-lipm-arrow-ghost"
                    markerWidth="8"
                    markerHeight="8"
                    refX="6"
                    refY="4"
                    orient="auto"
                  >
                    <path d="M0,0 L8,4 L0,8 Z" className={styles.svgArrowHeadWarn} />
                  </marker>
                </defs>

                <rect width={SVG_W} height={SVG_H} fill="url(#hero-lipm-grid)" />

                {/* Floor & scrolling metric ruler */}
                <rect x="0" y={LIPM_GROUND_Y} width={SVG_W} height={SVG_H - LIPM_GROUND_Y} className={styles.svgFloorFill} />
                <line x1="0" y1={LIPM_GROUND_Y} x2={SVG_W} y2={LIPM_GROUND_Y} className={styles.svgFloorLine} />
                {ticks.map(tx => {
                  const sx = lipmToX(tx);
                  if (sx < -20 || sx > SVG_W + 20) return null;
                  return (
                    <g key={tx}>
                      <line x1={sx} y1={LIPM_GROUND_Y} x2={sx} y2={LIPM_GROUND_Y + 8} className={styles.svgTickLine} />
                      <text x={sx} y={LIPM_GROUND_Y + 21} textAnchor="middle" className={styles.svgTickLabel}>
                        {tx.toFixed(2)}
                      </text>
                    </g>
                  );
                })}

                {/* ±π/4 fall tilt sector */}
                <path
                  d={`M ${stanceSvgX} ${LIPM_GROUND_Y} L ${stanceSvgX - fallFanDx} ${LIPM_GROUND_Y - fallFanDy} A ${fallFanR} ${fallFanR} 0 0 1 ${stanceSvgX + fallFanDx} ${LIPM_GROUND_Y - fallFanDy} Z`}
                  className={styles.svgFallFan}
                />

                {/* Active support foot polygon */}
                <rect
                  x={supXMin}
                  y={LIPM_GROUND_Y - 5}
                  width={Math.max(12, supXMax - supXMin)}
                  height="10"
                  rx="4"
                  className={styles.svgSupportZone}
                />

                {/* Plumb line & LIPM inverted pendulum rod */}
                <line x1={comX} y1={comY} x2={comX} y2={LIPM_GROUND_Y} className={styles.svgPlumbLine} />
                <line x1={copSvgX} y1={LIPM_GROUND_Y} x2={comX} y2={comY} className={styles.svgPendulumRod} />

                {/* Swing leg + foot */}
                <polyline
                  points={`${swingSvgX},${swingSvgY} ${(swingSvgX + hipX) * 0.5 + 8},${(swingSvgY + hipY) * 0.5 + 4} ${hipX},${hipY}`}
                  className={styles.svgLegSwing}
                />
                <rect
                  x={swingSvgX + lipmParams.footXMin * lScale}
                  y={swingSvgY - 7}
                  width={Math.max(16, (lipmParams.footXMax - lipmParams.footXMin) * lScale)}
                  height="7"
                  rx="3"
                  className={styles.svgFootSwing}
                />

                {/* Stance leg + foot */}
                <polyline
                  points={`${stanceSvgX},${LIPM_GROUND_Y} ${(stanceSvgX + hipX) * 0.5 - 4},${(LIPM_GROUND_Y + hipY) * 0.5} ${hipX},${hipY}`}
                  className={styles.svgLegStance}
                />
                <rect
                  x={stanceSvgX + lipmParams.footXMin * lScale}
                  y={LIPM_GROUND_Y - 8}
                  width={Math.max(18, (lipmParams.footXMax - lipmParams.footXMin) * lScale)}
                  height="8"
                  rx="3.5"
                  className={styles.svgFootStance}
                />

                {/* Robot torso silhouette (distinct G1 humanoid vs MicroDuck biped) */}
                <g transform={`translate(${comX} ${comY}) rotate(${torsoAngleDeg + fallBodyExtra})`}>
                  {robotId === 'g1_scale' ? (
                    <>
                      <rect x="-18" y="-34" width="36" height="54" rx="10" className={styles.svgTorsoG1} />
                      <circle cx="2" cy="-50" r="14" className={styles.svgTorsoG1} />
                      <rect x="4" y="-55" width="12" height="7" rx="3" className={styles.svgTorsoVisor} />
                    </>
                  ) : (
                    <>
                      <ellipse cx="0" cy="0" rx="30" ry="26" className={styles.svgDuckBody} />
                      <circle cx="10" cy="-28" r="18" className={styles.svgDuckBody} />
                      <path d="M 24 -30 L 42 -24 L 24 -19 Z" className={styles.svgDuckBeak} />
                      <circle cx="15" cy="-32" r="3.2" fill="#0f172a" />
                    </>
                  )}
                </g>

                {/* CoM, CoP, and Instantaneous Capture Point (xi) markers */}
                <circle cx={comX} cy={comY} r="7.5" className={styles.svgComMarker} />
                <text x={comX + 12} y={comY - 8} className={styles.svgMutedLabel}>
                  CoM
                </text>

                <circle cx={copSvgX} cy={LIPM_GROUND_Y} r="5.5" className={styles.svgCopMarker} />
                <text x={copSvgX} y={LIPM_GROUND_Y + 38} textAnchor="middle" className={styles.svgMutedLabel}>
                  CoP
                </text>

                <polygon
                  points={`${xiSvgX},${LIPM_GROUND_Y - 11} ${xiSvgX + 7},${LIPM_GROUND_Y - 4} ${xiSvgX},${LIPM_GROUND_Y + 3} ${xiSvgX - 7},${LIPM_GROUND_Y - 4}`}
                  className={xiOutside ? styles.svgDcmOut : styles.svgDcmOk}
                />
                <text x={xiSvgX} y={LIPM_GROUND_Y - 17} textAnchor="middle" className={xiOutside ? styles.svgHazardLabel : styles.svgMutedLabel}>
                  ξ
                </text>

                {/* Recent push ghost arrow */}
                {showGhostPush && (
                  <g>
                    <line
                      x1={comX - ghostLen}
                      y1={comY}
                      x2={comX - (ghostLen > 0 ? 18 : -18)}
                      y2={comY}
                      className={styles.svgPushGhost}
                      markerEnd="url(#hero-lipm-arrow-ghost)"
                    />
                    <text x={comX - ghostLen * 0.5} y={comY - 14} textAnchor="middle" className={styles.svgMutedLabel}>
                      {fmtSigned(lipmState.lastPushDv, 2)} m/s
                    </text>
                  </g>
                )}

                {/* Active drag impulse aim arrow */}
                {lipmDrag && (
                  <g>
                    <line
                      x1={lipmDrag.startX}
                      y1={lipmDrag.startY}
                      x2={lipmDrag.curX}
                      y2={lipmDrag.curY}
                      className={styles.svgPushArrow}
                      markerEnd="url(#hero-lipm-arrow)"
                    />
                    <text
                      x={clamp((lipmDrag.startX + lipmDrag.curX) * 0.5, 64, SVG_W - 64)}
                      y={Math.max(52, Math.min(lipmDrag.startY, lipmDrag.curY) - 12)}
                      textAnchor="middle"
                      className={styles.svgHazardLabel}
                    >
                      Δv = {fmtSigned(dragPreviewDv, 2)} m/s
                    </text>
                  </g>
                )}

                {/* Scale formula label */}
                <text x="16" y="30" className={styles.svgMutedLabel}>
                  z_c = {lipmParams.zC} m · ω₀ = {lipmOmega.toFixed(2)} s⁻¹
                </text>

                {/* Dynamic status pill (width-estimated & clamped inside viewBox) */}
                <g>
                  <rect
                    x={lipmPillX}
                    y="14"
                    width={lipmPillW}
                    height="24"
                    rx="12"
                    className={lipmPillClass}
                  />
                  <text
                    x={lipmPillX + lipmPillW * 0.5}
                    y="30"
                    textAnchor="middle"
                    className={lipmTextClass}
                  >
                    {lipmStatusLabel}
                  </text>
                </g>
              </svg>

              <div className={styles.canvasFooter}>
                <span className={styles.canvasHintChip}>
                  {lipmDrag
                    ? translate({id: 'heroStage.lipm.dragArrowHint', message: '松手施力'})
                    : translate({id: 'heroStage.lipm.hint', message: '在画布拖拽瞄准施力箭头，或点下方按钮推撞'})}
                </span>
              </div>
            </div>

            <div className={styles.controlsBar}>
              <div className={styles.controlGroup}>
                <div
                  className={styles.segmented}
                  role="group"
                  aria-label={translate({id: 'heroStage.lipm.robotGroupAria', message: '选择机器人尺度参数'})}
                >
                  <button
                    type="button"
                    aria-pressed={robotId === 'g1_scale'}
                    className={robotId === 'g1_scale' ? styles.segBtnActive : styles.segBtn}
                    onClick={() => handleRobotSwitch('g1_scale')}
                  >
                    {translate({id: 'heroStage.lipm.robotG1', message: 'G1 (0.78 m)'})}
                  </button>
                  <button
                    type="button"
                    aria-pressed={robotId === 'microduck_scale'}
                    className={robotId === 'microduck_scale' ? styles.segBtnActive : styles.segBtn}
                    onClick={() => handleRobotSwitch('microduck_scale')}
                  >
                    {translate({id: 'heroStage.lipm.robotDuck', message: 'MicroDuck (0.115 m)'})}
                  </button>
                </div>

                <button
                  type="button"
                  aria-pressed={autoStep}
                  className={autoStep ? styles.ctrlBtnActive : styles.ctrlBtnWarn}
                  onClick={() => setAutoStep(v => !v)}
                >
                  {autoStep
                    ? translate({id: 'heroStage.lipm.autoStepOn', message: '自动迈步：开'})
                    : translate({id: 'heroStage.lipm.autoStepOff', message: '自动迈步：关'})}
                </button>
              </div>

              <div className={styles.controlGroup}>
                <button
                  type="button"
                  className={styles.ctrlBtn}
                  onClick={() => triggerLipmPush(lipmParams.backPushDv)}
                >
                  {translate({id: 'heroStage.lipm.pushBack', message: '← 反推'})}
                </button>
                <button
                  type="button"
                  className={styles.ctrlBtnWarn}
                  onClick={() => triggerLipmPush(lipmParams.stepPushDv)}
                >
                  {translate({id: 'heroStage.lipm.pushStep', message: '迈步推 →'})}
                </button>
                <button
                  type="button"
                  className={styles.ctrlBtnDanger}
                  onClick={() => triggerLipmPush(lipmParams.hardPushDv)}
                >
                  {translate({id: 'heroStage.lipm.pushHard', message: '全力推 →'})}
                </button>
                <button type="button" className={styles.ctrlBtn} onClick={handleLipmReset}>
                  <RotateCcw size={13} aria-hidden="true" />
                  {translate({id: 'heroStage.lipm.reset', message: '弹性复位'})}
                </button>
              </div>
            </div>

            <div className={styles.telemetryGrid}>
              <div className={styles.telemetryCell}>
                <span className={styles.telemetryLabel}>
                  {translate({id: 'heroStage.lipm.metricTilt', message: '倾角 θ'})}
                </span>
                <span
                  className={`${styles.telemetryValue} ${
                    Math.abs(lipmState.thetaRad) > 0.56 ? styles.valDanger : Math.abs(lipmState.thetaRad) > 0.24 ? styles.valWarn : ''
                  }`}
                >
                  {fmtDeg(lipmState.thetaRad)}
                </span>
              </div>
              <div className={styles.telemetryCell}>
                <span className={styles.telemetryLabel}>
                  {translate({id: 'heroStage.lipm.metricDcm', message: '捕获点偏移 ξ'})}
                </span>
                <span className={`${styles.telemetryValue} ${xiOutside ? styles.valDanger : styles.valSafe}`}>
                  {fmtSigned(lipmState.xiX - lipmState.stanceFootX, 2)} m
                </span>
              </div>
              <div className={styles.telemetryCell}>
                <span className={styles.telemetryLabel}>
                  {translate({id: 'heroStage.lipm.metricSteps', message: '救回步数 / ω₀'})}
                </span>
                <span className={styles.telemetryValue}>
                  {lipmState.stepsTaken} {translate({id: 'heroStage.lipm.stepsUnit', message: '步'})} · {lipmOmega.toFixed(2)}
                </span>
              </div>
              <div className={styles.telemetryCell}>
                <span className={styles.telemetryLabel}>
                  {translate({id: 'heroStage.lipm.metricStatus', message: '平衡状态'})}
                </span>
                <span
                  className={`${styles.telemetryValue} ${
                    lipmState.status === 'FALLEN'
                      ? styles.valDanger
                      : lipmState.status === 'STEPPING'
                        ? styles.valWarn
                        : styles.valSafe
                  }`}
                >
                  {lipmStatusLabel}
                </span>
              </div>
            </div>

            <div className={styles.simMeta}>
              <p>
                {translate({
                  id: 'heroStage.lipm.note',
                  message: '教学简化模型：矢状面 2D LIPM 精确 ZOH 积分，复用 G1 / MicroDuck 尺度参数，非完整多刚体动力学。',
                })}
              </p>
              <Link className={styles.deepLink} to="/docs/practices/humanoid/balance-control/lipm-sandbox">
                {translate({id: 'heroStage.lipm.deepLink', message: '打开 LIPM 完整实验'})}
                <ArrowUpRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </>
        )}

        {mode === 'sim' && (
          <>
            <div className={styles.simViewport}>
              <img
                key={currentSim.id}
                src={simPaused ? currentSim.poster : currentSim.gif}
                alt={currentSim.alt}
                width="640"
                height="480"
              />
              <span className={styles.simBadge}>{currentSim.badge}</span>
              <button
                type="button"
                className={styles.simMotionToggle}
                onClick={() => setSimPaused(v => !v)}
                aria-label={simPaused ? translate({message: '播放背景动画'}) : translate({message: '暂停背景动画'})}
                title={simPaused ? translate({message: '播放背景动画'}) : translate({message: '暂停背景动画'})}
              >
                {simPaused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
              </button>
            </div>

            <div className={styles.controlsBar}>
              <div
                className={styles.segmented}
                role="group"
                aria-label={translate({id: 'home.stageTabsLabel', message: '切换机器人演示'})}
              >
                {showcase.map((item, idx) => (
                  <button
                    key={item.id}
                    ref={el => { simBtnRefs.current[idx] = el; }}
                    id={`hero-sim-btn-${item.id}`}
                    type="button"
                    aria-pressed={simIndex === idx}
                    className={simIndex === idx ? styles.segBtnActive : styles.segBtn}
                    onClick={() => setSimIndex(idx)}
                    onKeyDown={e => handleSimKeyDown(e, idx)}
                  >
                    {item.tab}
                  </button>
                ))}
              </div>
              <Link className={styles.deepLink} to={currentSim.to}>
                {currentSim.action}
                <ArrowUpRight size={14} aria-hidden="true" />
              </Link>
            </div>

            <div className={styles.simMeta}>
              <p>{currentSim.caption}</p>
            </div>

            <p className={styles.footnote}>
              {translate({
                id: 'heroStage.sim.note',
                message: '实录 MuJoCo / MuJoCo Warp（mjlab）仿真回放，点击右上方链接进入零配置在线仿真或完整实战章节。',
              })}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
