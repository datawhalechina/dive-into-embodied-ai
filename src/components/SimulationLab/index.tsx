import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import Link from '@docusaurus/Link';
import {useColorMode} from '@docusaurus/theme-common';
import {
  ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Play, Pause, RotateCcw, Crosshair,
  Gamepad2, Clapperboard, Maximize2, Square, Wind, Loader2,
  Flag, Mountain, Trophy, Sparkles, Compass, Zap,
  Building2, Trees, Sunset, MoonStar,
  LayoutGrid, SlidersHorizontal, X, Volume2, VolumeX, Video, Orbit, Hand, Moon, RefreshCw,
} from 'lucide-react';
import catalog from '@site/simulation/models.json';
import {arenaProfile, buildArena, type ArenaId} from '@site/simulation/runtime/arenas.mjs';
import type {EyeColorToken, EyeMoodToken} from '../../../codes/practices/quadruped/quaddle-mujoco/web/gamepad.mjs';
import type {QuaddleComboId} from '../../../codes/practices/quadruped/quaddle-mujoco/web/combos.mjs';
import OledEyes from '../QuaddleSimulator/OledEyes';
import QuaddleSkillDeck from './QuaddleSkillDeck';
import {BACKDROP_THEMES, type BackdropId} from './backdrops';
import {ROBOT_META, type RobotCategory} from './robotMeta';
import type {CameraMode} from './scene';
import {playCourseClear, playGateChime, playPushWhoosh, playUiTick} from './sfx';
import {useSimulation, type Mode, type Joint} from './useSimulation';
import {messages} from './messages';
import styles from './styles.module.css';

const keyMap: Record<string, string> = {
  KeyW: 'forward', ArrowUp: 'forward',
  KeyS: 'back', ArrowDown: 'back',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  KeyQ: 'strafeLeft', KeyE: 'strafeRight',
};

const MOOD_CYCLE: EyeMoodToken[] = ['ves', 'veH', 'veP', 'veS'];
const BEST_STORAGE_KEY = 'simulation-lab-best-v1';

type LabTab = 'skills' | 'tuning' | 'info';
type HangarFilter = 'all' | RobotCategory;

function readBestTimes(): Record<string, number> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(BEST_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function JointControl({joint, label, value, disabled, onChange}: {joint: Joint; label: string; value: number; disabled: boolean; onChange: (value: number) => void}) {
  const editing = useRef(false);
  const [degrees, setDegrees] = useState(value * 180 / Math.PI);
  useEffect(() => { if (!editing.current) setDegrees(value * 180 / Math.PI); }, [value]);
  return (
    <label className={styles.jointControl}>
      <span>{label}</span>
      <output>{degrees.toFixed(0)}°</output>
      <input
        type="range"
        min={joint.min * 180 / Math.PI}
        max={joint.max * 180 / Math.PI}
        step="1"
        value={degrees}
        disabled={disabled}
        onPointerDown={() => { editing.current = true; }}
        onPointerUp={() => { editing.current = false; }}
        onPointerCancel={() => { editing.current = false; }}
        onKeyDown={() => { editing.current = true; }}
        onKeyUp={() => { editing.current = false; }}
        onBlur={() => { editing.current = false; }}
        onChange={event => {
          const next = Number(event.target.value);
          setDegrees(next);
          onChange(next * Math.PI / 180);
        }}
      />
    </label>
  );
}

export default function SimulationLab() {
  const text = messages();
  const [modelId, setModelId] = useState(() => catalog.find(item => item.id === 'quaddle')?.id ?? catalog[0].id);
  const model = catalog.find(item => item.id === modelId)!;
  const meta = ROBOT_META[model.id] ?? ROBOT_META.go2;

  const [mode, setMode] = useState<Mode>('manual');
  const [arena, setArena] = useState<ArenaId>('open');
  const [speed, setSpeed] = useState(model.demoCommand[0] || .6);
  const [rate, setRate] = useState(1);
  const [follow, setFollow] = useState(true);
  const [cameraMode, setCameraMode] = useState<CameraMode>('chase');
  const [soundEnabled, setSoundEnabled] = useState(true);

  const [hangarOpen, setHangarOpen] = useState(false);
  const [hangarFilter, setHangarFilter] = useState<HangarFilter>('all');
  const [labOpen, setLabOpen] = useState(false);
  const [labTab, setLabTab] = useState<LabTab>('skills');

  const {colorMode} = useColorMode();
  const [backdrop, setBackdrop] = useState<BackdropId>(() => (colorMode === 'dark' ? 'night-observatory' : 'alpine-park'));
  const prevColorMode = useRef(colorMode);
  useEffect(() => {
    if (prevColorMode.current !== colorMode) {
      prevColorMode.current = colorMode;
      setBackdrop(colorMode === 'dark' ? 'night-observatory' : 'alpine-park');
    }
  }, [colorMode]);

  const initialHeading = useMemo(() => {
    const fwd = arenaProfile(model.id).fwd;
    return Math.atan2(fwd[1], fwd[0]);
  }, [model.id]);

  const sim = useSimulation(
    model.id,
    arena,
    model.cameraDistance,
    initialHeading,
    mode,
    backdrop,
    cameraMode,
    text.canvas,
  );

  const arenaRef = useRef<HTMLDivElement>(null);
  const workspace = useRef<HTMLDivElement>(null);
  const keys = useRef(new Set<string>());
  const pointers = useRef(new Map<number, string>());
  const pushStep = useRef(0);
  const [pressed, setPressed] = useState<string[]>([]);
  const [keyboardFocused, setKeyboardFocused] = useState(false);

  // Quaddle OLED eyes state
  const [eyeColor, setEyeColor] = useState<EyeColorToken>('vcb');
  const [eyeMood, setEyeMood] = useState<EyeMoodToken>('ves');
  const [listening, setListening] = useState(false);
  const [talking, setTalking] = useState(false);

  // Gamified arena state
  const arenaSpec = useMemo(() => buildArena(model.id, arena), [model.id, arena]);
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [score, setScore] = useState(0);
  const [runStart, setRunStart] = useState<number | null>(null);
  const [finishTime, setFinishTime] = useState<number | null>(null);
  const [newRecord, setNewRecord] = useState(false);
  const [captureFlash, setCaptureFlash] = useState<{text: string; seq: number} | null>(null);
  const [bestTimes, setBestTimes] = useState<Record<string, number>>({});
  const completedRef = useRef<string[]>([]);
  const runStartRef = useRef<number | null>(null);
  const finishedRef = useRef(false);
  const flashSeq = useRef(0);
  const flashTimer = useRef<number | null>(null);

  useEffect(() => { setBestTimes(readBestTimes()); }, []);

  const ready = sim.status === 'ready';
  const paused = sim.snapshot?.paused ?? false;
  const manual = mode === 'manual';
  const duck = model.kind === 'manual';
  const speedBounds: [number, number] | null = 'speedRange' in model && Array.isArray(model.speedRange)
    ? [model.speedRange[0], model.speedRange[1]]
    : null;
  const hasSpeedSlider = speedBounds !== null;
  const canPush = 'pushSpeed' in model && typeof model.pushSpeed === 'number';
  const isQuaddle = model.id === 'quaddle';

  const speedGears = useMemo(() => {
    if (!speedBounds) return [];
    const [lo, hi] = speedBounds;
    const round = (v: number) => Number(v.toFixed(hi <= 0.4 ? 2 : 1));
    if (isQuaddle) {
      return [
        {id: 'slow', label: text.gearSlow, value: 0.07},
        {id: 'standard', label: text.gearStandard, value: 0.13},
        {id: 'fast', label: text.gearFast, value: 0.18},
      ];
    }
    return [
      {id: 'slow', label: text.gearSlow, value: round(lo + (hi - lo) * 0.25)},
      {id: 'standard', label: text.gearStandard, value: round(lo + (hi - lo) * 0.62)},
      {id: 'fast', label: text.gearFast, value: round(hi)},
    ];
  }, [speedBounds, isQuaddle, text.gearSlow, text.gearStandard, text.gearFast]);

  const activeGearId = useMemo(() => {
    if (!speedGears.length) return null;
    let best = speedGears[0];
    let bestDiff = Math.abs(speed - best.value);
    for (const g of speedGears) {
      const d = Math.abs(speed - g.value);
      if (d < bestDiff) { best = g; bestDiff = d; }
    }
    return best.id;
  }, [speed, speedGears]);

  const availableSkills = useMemo(() => new Set(sim.skills), [sim.skills]);

  const modelText: Record<string, {brief: string; about: string; demo: string; demoInfo: string}> = {
    go2: {brief: text.go2Brief, about: text.go2Info, demo: text.walkPolicy, demoInfo: text.policyInfo},
    g1: {brief: text.g1Brief, about: text.g1Info, demo: text.g1Policy, demoInfo: text.g1PolicyInfo},
    h1: {brief: text.h1Brief, about: text.h1Info, demo: text.h1Policy, demoInfo: text.h1PolicyInfo},
    'h1-2': {brief: text.h12Brief, about: text.h12Info, demo: text.h12Policy, demoInfo: text.h12PolicyInfo},
    pupper: {brief: text.pupperBrief, about: text.pupperInfo, demo: text.pupperPolicy, demoInfo: text.pupperPolicyInfo},
    microduck: {brief: text.duckBrief, about: text.duckInfo, demo: text.duckPolicy, demoInfo: text.duckPolicyInfo},
    quaddle: {brief: text.quaddleBrief, about: text.quaddleInfo, demo: text.gaitDemo, demoInfo: text.gaitInfo},
  };
  const infoFor = (item: (typeof catalog)[number]) => modelText[item.id] ?? modelText[item.adapter];
  const description = manual ? (duck ? text.duckDescription : text.manualDescription) : text.showcaseDescription;

  const arenaOptions: {id: ArenaId; label: string; desc: string; icon: React.ReactNode}[] = [
    {id: 'open', label: text.arenaOpen, desc: text.arenaOpenDesc, icon: <Compass size={14} aria-hidden="true" />},
    {id: 'checkpoints', label: text.arenaCheckpoints, desc: text.arenaCheckpointsDesc, icon: <Flag size={14} aria-hidden="true" />},
    {id: 'slalom', label: text.arenaSlalom, desc: text.arenaSlalomDesc, icon: <Zap size={14} aria-hidden="true" />},
    {id: 'terrain', label: text.arenaTerrain, desc: text.arenaTerrainDesc, icon: <Mountain size={14} aria-hidden="true" />},
  ];
  const currentArena = arenaOptions.find(opt => opt.id === arena) ?? arenaOptions[0];

  const backdropOptions: {id: BackdropId; label: string; icon: React.ReactNode}[] = [
    {id: 'alpine-park', label: text.backdropAlpine, icon: <Trees size={13} aria-hidden="true" />},
    {id: 'sunset-track', label: text.backdropSunset, icon: <Sunset size={13} aria-hidden="true" />},
    {id: 'studio-lab', label: text.backdropStudio, icon: <Building2 size={13} aria-hidden="true" />},
    {id: 'night-observatory', label: text.backdropNight, icon: <MoonStar size={13} aria-hidden="true" />},
  ];

  const resetChallenge = useCallback(() => {
    completedRef.current = [];
    runStartRef.current = null;
    finishedRef.current = false;
    setCompletedIds([]);
    setScore(0);
    setRunStart(null);
    setFinishTime(null);
    setNewRecord(false);
    setCaptureFlash(null);
    if (flashTimer.current !== null) { window.clearTimeout(flashTimer.current); flashTimer.current = null; }
    const nextActive = arenaSpec.ordered ? arenaSpec.targets[0]?.id ?? null : null;
    sim.scene.current?.setArena(arena === 'open' ? null : arenaSpec, [], nextActive);
  }, [arena, arenaSpec, sim.scene]);

  useEffect(() => {
    resetChallenge();
  }, [ready, arenaSpec, resetChallenge]);

  useEffect(() => () => {
    if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
  }, []);

  // Evaluate live challenge checkpoints / crystal pickups
  useEffect(() => {
    if (!ready || arena === 'open' || paused || !sim.snapshot || finishedRef.current) return;
    const snap = sim.snapshot;
    if (snap.time === 0) return;

    if (runStartRef.current === null && (pressed.length > 0 || !manual || (snap.skill && snap.skill !== 'kup') || (snap.time > 0.6 && snap.speed > 0.045))) {
      runStartRef.current = snap.time;
      setRunStart(snap.time);
    }

    const done = completedRef.current;
    const candidates = arenaSpec.ordered
      ? (arenaSpec.targets[done.length] ? [arenaSpec.targets[done.length]] : [])
      : arenaSpec.targets.filter(t => !done.includes(t.id));

    const px = snap.position[0];
    const py = snap.position[1];
    let gained = 0;
    const newlyDone: string[] = [];
    for (const target of candidates) {
      if (Math.hypot(px - target.pos[0], py - target.pos[1]) <= target.radius) {
        newlyDone.push(target.id);
        gained += target.points;
      }
    }
    if (!newlyDone.length) return;

    const nextDone = [...done, ...newlyDone];
    completedRef.current = nextDone;
    setCompletedIds(nextDone);
    const nextActive = arenaSpec.ordered ? arenaSpec.targets[nextDone.length]?.id ?? null : null;
    sim.scene.current?.updateArenaProgress(nextDone, nextActive);

    const isFinished = nextDone.length >= arenaSpec.targets.length;
    if (isFinished) {
      finishedRef.current = true;
      const elapsed = Math.max(0.1, Number((snap.time - (runStartRef.current ?? 0)).toFixed(1)));
      const speedBonus = Math.max(0, Math.round((arenaSpec.parSec * 1.5 - elapsed) * 15));
      gained += speedBonus;
      setFinishTime(elapsed);
      playCourseClear(soundEnabled);
      const recordKey = `${model.id}:${arena}`;
      setBestTimes(prev => {
        const prevBest = prev[recordKey];
        if (!prevBest || elapsed < prevBest) {
          setNewRecord(true);
          const updated = {...prev, [recordKey]: elapsed};
          try { window.localStorage.setItem(BEST_STORAGE_KEY, JSON.stringify(updated)); } catch {}
          return updated;
        }
        return prev;
      });
    } else {
      playGateChime(soundEnabled, nextDone.length - 1);
    }

    setScore(prev => prev + gained);
    flashSeq.current += 1;
    setCaptureFlash({text: `+${gained}`, seq: flashSeq.current});
    if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setCaptureFlash(null), 1100);
  }, [ready, arena, paused, sim.snapshot, arenaSpec, pressed.length, manual, model.id, sim.scene, soundEnabled]);

  const commandRef = useRef((active: string[], clearSkill = false) => {});
  commandRef.current = (active, clearSkill = false) => {
    const has = (key: string) => active.includes(key) ? 1 : 0;
    const f = has('forward') - has('back');
    const s = has('strafeLeft') - has('strafeRight');
    const t = has('left') - has('right');
    if (isQuaddle) {
      const gearRatio = speedBounds ? Math.max(0.6, Math.min(1.25, speed / 0.13)) : 1;
      const x = f > 0 ? speed : f < 0 ? -Math.min(speed * 0.9, 0.14) : 0;
      const y = s * Math.min(0.052, 0.045 * gearRatio);
      const z = t * (f !== 0 ? Math.min(0.85, 0.65 * gearRatio) : Math.min(1.28, 1.12 * gearRatio));
      sim.send({type: 'command', value: [x, y, z], clearSkill});
      return;
    }
    const x = hasSpeedSlider
      ? f * Math.min(speed, f < 0 ? .5 : 1)
      : f;
    const y = hasSpeedSlider
      ? s * Math.min(speed, .5)
      : s;
    const z = t * .7;
    sim.send({type: 'command', value: [x, y, z], clearSkill});
  };
  const syncInput = useCallback((clearSkill = false) => {
    const active = [...new Set([...keys.current].map(code => keyMap[code]).filter(Boolean).concat([...pointers.current.values()]))];
    setPressed(active); commandRef.current(active, clearSkill);
  }, []);
  const stopInput = useCallback((clearSkill = false) => {
    keys.current.clear(); pointers.current.clear(); setPressed([]); commandRef.current([], clearSkill);
  }, []);

  useEffect(() => {
    const hidden = () => { if (document.hidden) stopInput(); };
    const onBlur = () => stopInput();
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', hidden);
    return () => { window.removeEventListener('blur', onBlur); document.removeEventListener('visibilitychange', hidden); };
  }, [stopInput]);
  useEffect(() => { stopInput(true); }, [modelId, arena, mode, paused, sim.suspended, ready, stopInput]);
  useEffect(() => {
    if (ready && manual && !hangarOpen) arenaRef.current?.focus({preventScroll: true});
    else if (!ready) setKeyboardFocused(false);
  }, [ready, manual, modelId, arena, hangarOpen]);
  useEffect(() => { commandRef.current(pressed); }, [speed]);
  useEffect(() => { if (ready) { sim.send({type: 'rate', value: rate}); sim.scene.current?.setFollow(follow); } }, [ready, rate, follow]);

  const selectRobot = useCallback((nextId: string, autoLaunch = false) => {
    const target = catalog.find(item => item.id === nextId);
    if (!target) return;
    stopInput(true);
    setModelId(target.id);
    setSpeed(target.demoCommand[0] || .4);
    if (target.kind === 'manual') setMode('manual');
    if (target.id !== 'quaddle' && labTab === 'skills') setLabTab('tuning');
    playUiTick(soundEnabled, 600);
    if (autoLaunch && sim.status === 'idle') {
      sim.start();
    }
  }, [stopInput, labTab, soundEnabled, sim]);

  const chooseMode = (value: Mode) => {
    if (duck && value === 'showcase') return;
    stopInput(true);
    setMode(value);
    playUiTick(soundEnabled, 660);
  };

  const reset = () => {
    stopInput(true);
    sim.send({type: 'reset'});
    sim.scene.current?.resetView();
    resetChallenge();
    playUiTick(soundEnabled, 520);
    if (ready && manual) arenaRef.current?.focus({preventScroll: true});
  };

  const togglePause = () => {
    stopInput();
    sim.send({type: 'pause', value: !paused});
    playUiTick(soundEnabled, paused ? 680 : 460);
  };

  const applyPush = () => {
    if (!ready || paused || !canPush) return;
    const dirs: [number, number][] = [[0, 1], [0, -1], [1, 0], [-1, 0]];
    const dir = dirs[pushStep.current++ % dirs.length];
    const mag = ('pushSpeed' in model && typeof model.pushSpeed === 'number') ? model.pushSpeed : .5;
    sim.send({type: 'push', value: [dir[0] * mag, dir[1] * mag]});
    sim.scene.current?.triggerShake(0.28);
    playPushWhoosh(soundEnabled);
  };

  const toggleCameraMode = useCallback(() => {
    setCameraMode(prev => (prev === 'chase' ? 'orbit' : 'chase'));
    playUiTick(soundEnabled, 740);
  }, [soundEnabled]);

  const sendQuaddleSkill = useCallback((token: string, bodyPose: [number, number] = [0, 0]) => {
    if (!ready || paused || !isQuaddle) return;
    if (!manual) setMode('manual');
    keys.current.clear();
    pointers.current.clear();
    setPressed([]);
    sim.send({type: 'skill', token, bodyPose});
    playUiTick(soundEnabled, 760);
  }, [ready, paused, isQuaddle, manual, sim, soundEnabled]);

  const sendQuaddleCombo = useCallback((comboId: QuaddleComboId) => {
    if (!ready || paused || !isQuaddle) return;
    if (!manual) setMode('manual');
    keys.current.clear();
    pointers.current.clear();
    setPressed([]);
    sim.send({type: 'combo', id: comboId});
    playUiTick(soundEnabled, 780);
  }, [ready, paused, isQuaddle, manual, sim, soundEnabled]);

  const toggleQuaddleGyro = useCallback(() => {
    if (!ready || !isQuaddle) return;
    sim.send({type: 'gyro', value: !(sim.snapshot?.gyroEnabled ?? true)});
  }, [ready, isQuaddle, sim]);

  const toggleQuaddleResidual = useCallback(() => {
    if (!ready || !isQuaddle) return;
    sim.send({type: 'residual', value: !(sim.snapshot?.residualEnabled ?? true)});
  }, [ready, isQuaddle, sim]);

  const cycleOledMood = useCallback(() => {
    setEyeMood(prev => {
      const idx = MOOD_CYCLE.indexOf(prev);
      return MOOD_CYCLE[(idx + 1) % MOOD_CYCLE.length];
    });
    playUiTick(soundEnabled, 880);
  }, [soundEnabled]);

  const pointerButton = (direction: string, label: string, icon: React.ReactNode, key: string, compact = false) => (
    <button
      type="button"
      className={compact ? styles.hudKey : styles.direction}
      aria-label={label}
      title={label}
      aria-pressed={pressed.includes(direction)}
      disabled={!ready || paused || !manual}
      onMouseDown={event => event.preventDefault()}
      onPointerDown={event => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        pointers.current.set(event.pointerId, direction);
        syncInput(true);
      }}
      onPointerUp={event => { pointers.current.delete(event.pointerId); syncInput(true); }}
      onPointerCancel={event => { pointers.current.delete(event.pointerId); syncInput(true); }}
      onLostPointerCapture={event => { pointers.current.delete(event.pointerId); syncInput(true); }}
      onKeyDown={event => { if ([' ', 'Enter'].includes(event.key)) { event.preventDefault(); pointers.current.set(-1, direction); syncInput(true); } }}
      onKeyUp={event => { if ([' ', 'Enter'].includes(event.key)) { event.preventDefault(); pointers.current.delete(-1); syncInput(true); } }}
      onBlur={() => stopInput()}
    >
      {compact ? <kbd>{key}</kbd> : <>{icon}<kbd aria-hidden="true">{key}</kbd></>}
    </button>
  );

  const handleWorkspaceKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.code === 'Escape') {
      if (hangarOpen) { event.preventDefault(); setHangarOpen(false); return; }
      if (labOpen) { event.preventDefault(); setLabOpen(false); return; }
    }
    if (hangarOpen) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const tag = (event.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (event.code === 'Space' && !event.repeat && ready && tag !== 'BUTTON' && tag !== 'A') {
      event.preventDefault(); togglePause(); return;
    }
    if (event.code === 'KeyR' && !event.repeat && ready) { event.preventDefault(); reset(); return; }
    if (event.code === 'KeyP' && !event.repeat && ready && !paused && canPush) { event.preventDefault(); applyPush(); return; }
    if (event.code === 'KeyC' && !event.repeat && ready) { event.preventDefault(); toggleCameraMode(); return; }
    if (hasSpeedSlider && !event.repeat && ready && manual) {
      if (event.code === 'Digit1' && speedGears[0]) { event.preventDefault(); setSpeed(speedGears[0].value); playUiTick(soundEnabled, 540); return; }
      if (event.code === 'Digit2' && speedGears[1]) { event.preventDefault(); setSpeed(speedGears[1].value); playUiTick(soundEnabled, 660); return; }
      if (event.code === 'Digit3' && speedGears[2]) { event.preventDefault(); setSpeed(speedGears[2].value); playUiTick(soundEnabled, 780); return; }
    }
    if (isQuaddle && !event.repeat && ready && event.code === 'KeyV') { event.preventDefault(); toggleQuaddleResidual(); return; }
    if (isQuaddle && !event.repeat && ready && !paused && manual) {
      if (event.code === 'KeyH') { event.preventDefault(); sendQuaddleSkill('khi'); return; }
      if (event.code === 'KeyX') { event.preventDefault(); sendQuaddleSkill('krest'); return; }
      if (event.code === 'KeyG') { event.preventDefault(); sendQuaddleSkill('krc'); return; }
      if (event.code === 'KeyO') { event.preventDefault(); toggleQuaddleGyro(); return; }
    }
    if (!manual || !ready || paused || !keyMap[event.code]) return;
    event.preventDefault();
    if (!event.repeat) { keys.current.add(event.code); syncInput(true); }
  };

  const handleWorkspaceKeyUp = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (keyMap[event.code] && keys.current.has(event.code)) {
      event.preventDefault(); keys.current.delete(event.code); syncInput(true);
    }
  };

  const elapsedChallenge = finishTime ?? (runStart !== null && sim.snapshot ? Math.max(0, sim.snapshot.time - runStart) : 0);
  const recordKey = `${model.id}:${arena}`;
  const bestTime = bestTimes[recordKey];
  const rank = finishTime === null ? null : finishTime <= arenaSpec.parSec ? 'S' : finishTime <= arenaSpec.parSec * 1.45 ? 'A' : 'B';
  const liveSpeed = sim.snapshot?.speed ?? 0;
  const maxRefSpeed = speedBounds ? speedBounds[1] : 1;
  const speedPercent = Math.min(100, Math.round((liveSpeed / Math.max(0.05, maxRefSpeed)) * 100));

  const filteredRoster = useMemo(() => {
    if (hangarFilter === 'all') return catalog;
    return catalog.filter(item => (ROBOT_META[item.id]?.category ?? 'quadruped') === hangarFilter);
  }, [hangarFilter]);

  const openLabDrawer = (preferredTab?: LabTab) => {
    if (preferredTab) setLabTab(preferredTab);
    else if (isQuaddle) setLabTab('skills');
    else setLabTab('tuning');
    setLabOpen(true);
  };

  return (
    <main className={styles.lab}>
      <h1 className={styles.srOnly}>{text.title}</h1>

      <div
        ref={workspace}
        className={styles.gameShell}
        onFocus={() => setKeyboardFocused(true)}
        onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setKeyboardFocused(false);
            stopInput();
          }
        }}
        onKeyDown={handleWorkspaceKeyDown}
        onKeyUp={handleWorkspaceKeyUp}
      >
        <section className={styles.stageFrame} aria-label={model.name}>
          <div ref={sim.surface} className={styles.stage}>
            <div
              ref={arenaRef}
              className={styles.arena}
              tabIndex={ready && manual ? 0 : -1}
              role="group"
              aria-label={text.keyboardArea}
              aria-describedby="simulation-controls-help"
              onPointerDown={() => { if (ready && manual) arenaRef.current?.focus({preventScroll: true}); }}
            >
              <div ref={sim.host} className={styles.canvas} />
            </div>

            {/* TOP FLOATING GAME HUD */}
            <div className={styles.hudTopBar}>
              <div className={styles.hudTopLeft}>
                <div className={styles.hudPillGroup} role="group" aria-label={text.mode}>
                  <button
                    type="button"
                    aria-pressed={manual}
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => chooseMode('manual')}
                  >
                    <Gamepad2 size={14} aria-hidden="true" />
                    <span>{text.manual}</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={!manual}
                    disabled={duck}
                    title={duck ? text.duckNoPolicy : undefined}
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => chooseMode('showcase')}
                  >
                    <Clapperboard size={14} aria-hidden="true" />
                    <span>{text.showcase}</span>
                  </button>
                </div>

                <div className={styles.hudPillGroup} role="group" aria-label={text.arenaLabel}>
                  {arenaOptions.map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={arena === opt.id}
                      title={opt.desc}
                      onMouseDown={e => e.preventDefault()}
                      onClick={() => {
                        stopInput(true);
                        setArena(opt.id);
                        playUiTick(soundEnabled, 680);
                      }}
                    >
                      {opt.icon}
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className={styles.hudTopRight}>
                <div className={styles.hudPillGroup} role="group" aria-label={text.backdropLabel}>
                  {backdropOptions.map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={backdrop === opt.id}
                      title={opt.label}
                      onMouseDown={e => e.preventDefault()}
                      onClick={() => {
                        setBackdrop(opt.id);
                        playUiTick(soundEnabled, 700);
                        if (ready && manual) arenaRef.current?.focus({preventScroll: true});
                      }}
                    >
                      {opt.icon}
                      <span className={styles.backdropText}>{opt.label}</span>
                    </button>
                  ))}
                </div>

                <div className={styles.hudIconRow}>
                  {ready && (
                    <>
                      <button
                        type="button"
                        className={styles.hudChipBtn}
                        aria-pressed={cameraMode === 'chase'}
                        title={text.cameraToggleTitle}
                        onMouseDown={e => e.preventDefault()}
                        onClick={toggleCameraMode}
                      >
                        {cameraMode === 'chase' ? <Video size={14} aria-hidden="true" /> : <Orbit size={14} aria-hidden="true" />}
                        <span className={styles.camLabel}>{cameraMode === 'chase' ? text.cameraChase : text.cameraOrbit}</span>
                      </button>
                      <button
                        type="button"
                        className={styles.hudIconBtn}
                        aria-label={soundEnabled ? text.soundOn : text.soundOff}
                        title={soundEnabled ? text.soundOn : text.soundOff}
                        aria-pressed={soundEnabled}
                        onMouseDown={e => e.preventDefault()}
                        onClick={() => setSoundEnabled(v => !v)}
                      >
                        {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
                      </button>
                      <button
                        type="button"
                        className={styles.hudIconBtn}
                        onMouseDown={e => e.preventDefault()}
                        onClick={() => sim.scene.current?.resetView()}
                        aria-label={text.resetCamera}
                        title={text.resetCamera}
                      >
                        <Crosshair size={15} />
                      </button>
                      <button
                        type="button"
                        className={styles.hudIconBtn}
                        onMouseDown={e => e.preventDefault()}
                        onClick={() => {
                          if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
                          else workspace.current?.requestFullscreen?.().then(() => arenaRef.current?.focus({preventScroll: true})).catch(() => {});
                        }}
                        aria-label={text.fullscreen}
                        title={text.fullscreen}
                      >
                        <Maximize2 size={15} />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className={styles.hudLabBtn}
                    aria-pressed={labOpen}
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => (labOpen ? setLabOpen(false) : openLabDrawer())}
                  >
                    <SlidersHorizontal size={14} aria-hidden="true" />
                    <span>{text.labDrawerOpen}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* CHALLENGE TELEMETRY & VICTORY CARD */}
            {ready && arena !== 'open' && (
              <div className={styles.gameHud} role="status" aria-live="polite">
                <span className={styles.gameStat}>
                  <Flag size={13} aria-hidden="true" />
                  <strong>{completedIds.length}/{arenaSpec.targets.length}</strong>
                </span>
                <span className={styles.gameSep} aria-hidden="true" />
                <span className={styles.gameStat}>
                  <strong>{elapsedChallenge.toFixed(1)}s</strong>
                </span>
                <span className={styles.gameSep} aria-hidden="true" />
                <span className={styles.gameStat}>
                  <Sparkles size={13} aria-hidden="true" />
                  <strong>{score}</strong>
                </span>
                {bestTime !== undefined && (
                  <>
                    <span className={styles.gameSep} aria-hidden="true" />
                    <span className={styles.gameBest}>{text.challengeBest} {bestTime.toFixed(1)}s</span>
                  </>
                )}
              </div>
            )}

            {captureFlash && (
              <div key={captureFlash.seq} className={styles.scorePop} aria-hidden="true">{captureFlash.text}</div>
            )}

            {ready && finishTime !== null && arena !== 'open' && (
              <div className={styles.victoryCard} role="status">
                <div className={styles.victoryHead}>
                  <Trophy size={18} aria-hidden="true" />
                  <strong>{text.challengeClear}</strong>
                  {rank && <span className={styles.rankBadge} data-rank={rank}>{text.challengeRank} {rank}</span>}
                  {newRecord && <span className={styles.recordBadge}>{text.challengeNewBest}</span>}
                </div>
                <div className={styles.victoryMeta}>
                  <span>{finishTime.toFixed(1)} s</span>
                  <span>·</span>
                  <span>{text.challengeScore} {score}</span>
                </div>
                <button type="button" className={styles.victoryBtn} onClick={reset}>
                  <RotateCcw size={14} aria-hidden="true" />
                  {text.challengeReplay}
                </button>
              </div>
            )}

            {/* BOTTOM FLOATING GAME HUD (only when simulation is live) */}
            {ready && (
              <div className={styles.hudBottomBar}>
                {/* Bottom-Left: Live Speedometer + Speed Gears + Interactive Mini WASD */}
                <div className={styles.hudBottomLeft}>
                  {manual && (
                    <div className={styles.hudKeyPad} role="group" aria-label={text.directionPad}>
                      <div className={styles.hudKeyRow}>
                        {pointerButton('strafeLeft', duck ? text.rollLeft : text.strafeLeft, <ArrowLeft size={13} />, 'Q', true)}
                        {pointerButton('forward', duck ? text.headUp : text.forward, <ArrowUp size={13} />, 'W', true)}
                        {pointerButton('strafeRight', duck ? text.rollRight : text.strafeRight, <ArrowRight size={13} />, 'E', true)}
                      </div>
                      <div className={styles.hudKeyRow}>
                        {pointerButton('left', duck ? text.headLeft : text.left, <ArrowLeft size={13} />, 'A', true)}
                        {pointerButton('back', duck ? text.headDown : text.back, <ArrowDown size={13} />, 'S', true)}
                        {pointerButton('right', duck ? text.headRight : text.right, <ArrowRight size={13} />, 'D', true)}
                      </div>
                    </div>
                  )}

                  <div className={styles.speedHud}>
                    <div className={styles.speedHudHead}>
                      <span className={styles.liveDot} data-paused={paused || sim.suspended} />
                      <strong className={styles.speedValue}>{liveSpeed.toFixed(2)}</strong>
                      <span className={styles.speedUnit}>m/s</span>
                    </div>
                    <div className={styles.speedTrack} aria-hidden="true">
                      <span className={styles.speedFill} style={{width: `${speedPercent}%`}} />
                    </div>
                    {hasSpeedSlider && speedGears.length > 0 && manual && (
                      <div className={styles.hudGearRow} role="group" aria-label={text.gearLabel}>
                        {speedGears.map((gear, idx) => (
                          <button
                            key={gear.id}
                            type="button"
                            className={styles.hudGearBtn}
                            aria-pressed={activeGearId === gear.id}
                            onMouseDown={e => e.preventDefault()}
                            onClick={() => {
                              setSpeed(gear.value);
                              playUiTick(soundEnabled, 540 + idx * 120);
                            }}
                          >
                            <kbd>{idx + 1}</kbd>
                            <span>{gear.label}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Bottom-Center: Game Action Hotbar */}
                <div className={styles.hudHotbar} role="toolbar" aria-label={text.controls}>
                  <button
                    type="button"
                    className={styles.hotBtn}
                    onMouseDown={e => e.preventDefault()}
                    onClick={togglePause}
                    title={paused ? text.resume : text.pause}
                  >
                    {paused ? <Play size={14} /> : <Pause size={14} />}
                    <span>{paused ? text.resume : text.pause}</span>
                  </button>
                  <button
                    type="button"
                    className={styles.hotBtn}
                    onMouseDown={e => e.preventDefault()}
                    onClick={reset}
                    title={`${text.reset} (R)`}
                  >
                    <RotateCcw size={14} />
                    <span>{text.reset}</span>
                    <kbd>R</kbd>
                  </button>
                  {canPush && (
                    <button
                      type="button"
                      className={styles.hotBtn}
                      disabled={paused}
                      onMouseDown={e => e.preventDefault()}
                      onClick={applyPush}
                      title={text.pushTitle}
                    >
                      <Wind size={14} />
                      <span>{text.push}</span>
                      <kbd>P</kbd>
                    </button>
                  )}

                  {isQuaddle && manual && (
                    <>
                      <span className={styles.hotSep} aria-hidden="true" />
                      <button
                        type="button"
                        className={styles.hotBtn}
                        disabled={paused}
                        aria-pressed={sim.snapshot?.skill === 'khi'}
                        onMouseDown={e => e.preventDefault()}
                        onClick={() => sendQuaddleSkill('khi')}
                      >
                        <Hand size={14} />
                        <span>{text.quickWave}</span>
                        <kbd>H</kbd>
                      </button>
                      <button
                        type="button"
                        className={styles.hotBtn}
                        disabled={paused}
                        aria-pressed={sim.snapshot?.skill === 'krest'}
                        onMouseDown={e => e.preventDefault()}
                        onClick={() => sendQuaddleSkill('krest')}
                      >
                        <Moon size={14} />
                        <span>{text.quickRest}</span>
                        <kbd>X</kbd>
                      </button>
                      <button
                        type="button"
                        className={styles.hotBtn}
                        disabled={paused}
                        aria-pressed={sim.snapshot?.skill === 'krc'}
                        onMouseDown={e => e.preventDefault()}
                        onClick={() => sendQuaddleSkill('krc')}
                      >
                        <RefreshCw size={14} />
                        <span>{text.quickRecover}</span>
                        <kbd>G</kbd>
                      </button>
                      <button
                        type="button"
                        className={`${styles.hotBtn} ${styles.hotBtnAccent}`}
                        onMouseDown={e => e.preventDefault()}
                        onClick={() => openLabDrawer('skills')}
                      >
                        <Sparkles size={14} />
                        <span>{text.quickAllSkills}</span>
                      </button>
                    </>
                  )}
                </div>

                {/* Bottom-Right: Quaddle Interactive OLED Eyes + Contextual Focus Hint */}
                <div className={styles.hudBottomRight}>
                  {manual && !keyboardFocused && (
                    <span className={styles.focusPill}>{text.focusHint}</span>
                  )}
                  {(paused || sim.suspended) && (
                    <span className={styles.statusWarnPill}>
                      {sim.suspended ? text.suspended : text.paused}
                    </span>
                  )}
                  {isQuaddle && (
                    <button
                      type="button"
                      className={styles.oledBtn}
                      title={text.oledMoodHint}
                      aria-label={text.oledMoodHint}
                      onMouseDown={e => e.preventDefault()}
                      onClick={cycleOledMood}
                    >
                      <OledEyes
                        colorToken={eyeColor}
                        moodToken={eyeMood}
                        listening={listening}
                        talking={talking}
                        activeToken={sim.snapshot?.skill ?? 'kup'}
                        compact
                      />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* OPENING GAME TITLE COVER / LOADING / ERROR OVERLAY */}
            {sim.status !== 'ready' && (
              <div className={styles.cover} role="status">
                <div
                  className={styles.coverBg}
                  aria-hidden="true"
                  style={{backgroundImage: `url("${sim.assetBase}backdrops/${BACKDROP_THEMES[backdrop].file}")`}}
                />
                <div className={styles.coverCard}>
                  <div className={styles.coverPortraitWrap}>
                    <img
                      src={`${sim.assetBase}thumbnails/${model.id}.webp`}
                      alt={model.name}
                      className={styles.coverPortrait}
                    />
                    <span className={styles.coverHeightBadge}>{meta.height}</span>
                  </div>
                  <div className={styles.coverContent}>
                    <div className={styles.coverMetaRow}>
                      <span className={styles.coverCategory}>
                        {meta.category === 'quadruped' ? text.catQuadrupedShort : text.catBipedShort}
                      </span>
                      <span className={styles.coverSpec}>{meta.specBadge}</span>
                    </div>
                    <h2>
                      {sim.status === 'loading'
                        ? text.loading
                        : sim.status === 'error'
                          ? text.error
                          : model.name}
                    </h2>
                    <p>{sim.status === 'error' ? text.errorHint : infoFor(model).brief}</p>
                    <p className={styles.coverDesc}>
                      {sim.status === 'error' ? '' : description}
                    </p>
                    <div className={styles.coverActions}>
                      {sim.status === 'loading' ? (
                        <span className={styles.loadingPill}>
                          <Loader2 size={17} className={styles.spinner} aria-hidden="true" />
                          <span>{text.loading}</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className={styles.primary}
                          onClick={() => {
                            playUiTick(soundEnabled, 720);
                            sim.start();
                          }}
                        >
                          <Play size={17} aria-hidden="true" />
                          <span>{sim.status === 'error' ? text.retry : text.load}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className={styles.secondaryCoverBtn}
                        onClick={() => setHangarOpen(true)}
                      >
                        <LayoutGrid size={15} aria-hidden="true" />
                        <span>{text.hangarOpen} ({catalog.length})</span>
                      </button>
                    </div>
                    <small>{text.download}</small>
                    {sim.status === 'error' && (
                      <details>
                        <summary>{text.errorDetails}</summary>
                        <pre>{sim.error}</pre>
                      </details>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* COLLAPSIBLE LAB INSPECTOR DRAWER */}
            {labOpen && (
              <div className={styles.drawerBackdrop} onClick={() => setLabOpen(false)}>
                <aside
                  className={styles.labDrawer}
                  aria-label={text.labDrawerTitle}
                  onClick={e => e.stopPropagation()}
                >
                  <div className={styles.drawerHead}>
                    <div>
                      <strong>{text.labDrawerTitle}</strong>
                      <small>{model.name} · {meta.height} · {meta.specBadge}</small>
                    </div>
                    <button
                      type="button"
                      className={styles.drawerClose}
                      onClick={() => setLabOpen(false)}
                      aria-label={text.labDrawerClose}
                    >
                      <X size={16} />
                    </button>
                  </div>

                  <div className={styles.drawerTabs} role="tablist">
                    {isQuaddle && (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={labTab === 'skills'}
                        onClick={() => setLabTab('skills')}
                      >
                        {text.labTabSkills}
                      </button>
                    )}
                    <button
                      type="button"
                      role="tab"
                      aria-selected={labTab === 'tuning'}
                      onClick={() => setLabTab('tuning')}
                    >
                      {text.labTabTuning}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={labTab === 'info'}
                      onClick={() => setLabTab('info')}
                    >
                      {text.labTabInfo}
                    </button>
                  </div>

                  <div className={styles.drawerBody}>
                    {labTab === 'skills' && isQuaddle && (
                      <QuaddleSkillDeck
                        ready={ready}
                        disabled={paused || !manual}
                        activeSkill={sim.snapshot?.skill ?? null}
                        availableSkills={availableSkills}
                        gyroEnabled={sim.snapshot?.gyroEnabled ?? true}
                        residualAvailable={sim.snapshot?.residualAvailable ?? true}
                        residualEnabled={sim.snapshot?.residualEnabled ?? true}
                        residualActive={sim.snapshot?.residualActive ?? false}
                        activeCombo={sim.snapshot?.activeCombo ?? null}
                        comboStep={sim.snapshot?.comboStep ?? 0}
                        comboTotal={sim.snapshot?.comboTotal ?? 0}
                        supineBlocked={sim.snapshot?.recoveryStatus === 'unreachable_supine'}
                        eyeColor={eyeColor}
                        eyeMood={eyeMood}
                        listening={listening}
                        talking={talking}
                        onSkill={sendQuaddleSkill}
                        onCombo={sendQuaddleCombo}
                        onToggleGyro={toggleQuaddleGyro}
                        onToggleResidual={toggleQuaddleResidual}
                        onEyeColor={setEyeColor}
                        onEyeMood={setEyeMood}
                        onToggleListening={() => setListening(v => !v)}
                        onToggleTalking={() => setTalking(v => !v)}
                        labels={{
                          deckTitle: text.quaddleDeckTitle,
                          deckHint: text.quaddleDeckHint,
                          tabPostures: text.quaddleTabPostures,
                          tabCombos: text.quaddleTabCombos,
                          tabExtended: text.quaddleTabExtended,
                          tabStunts: text.quaddleTabStunts,
                          directionsGroup: text.quaddleDirectionsGroup,
                          residualOn: text.quaddleResidualOn,
                          residualOff: text.quaddleResidualOff,
                          residualLive: text.quaddleResidualLive,
                          comboBarLabel: text.quaddleComboBarLabel,
                          comboNames: {
                            ppo_showcase: text.quaddleComboShowcase,
                            ppo_switch: text.quaddleComboSwitch,
                            ppo_carousel: text.quaddleComboCarousel,
                            stunt_routine: text.quaddleComboStunt,
                          },
                          comboHints: {
                            ppo_showcase: text.quaddleComboShowcaseHint,
                            ppo_switch: text.quaddleComboSwitchHint,
                            ppo_carousel: text.quaddleComboCarouselHint,
                            stunt_routine: text.quaddleComboStuntHint,
                          },
                        }}
                      />
                    )}

                    {labTab === 'tuning' && (
                      <div className={styles.drawerStack}>
                        {manual ? (
                          <>
                            <div className={styles.pad} role="group" aria-label={text.directionPad}>
                              <span />{pointerButton('forward', duck ? text.headUp : text.forward, <ArrowUp size={18} />, 'W')}<span />
                              {pointerButton('left', duck ? text.headLeft : text.left, <ArrowLeft size={18} />, 'A')}
                              <button
                                type="button"
                                className={styles.stop}
                                disabled={!ready || paused}
                                onMouseDown={event => event.preventDefault()}
                                onClick={() => stopInput(true)}
                                aria-label={text.stop}
                                title={text.stop}
                              >
                                <Square size={14} />
                              </button>
                              {pointerButton('right', duck ? text.headRight : text.right, <ArrowRight size={18} />, 'D')}
                              <span />{pointerButton('back', duck ? text.headDown : text.back, <ArrowDown size={18} />, 'S')}<span />
                            </div>
                            <div className={styles.strafe}>
                              {pointerButton('strafeLeft', duck ? text.rollLeft : text.strafeLeft, <ArrowLeft size={16} />, 'Q')}
                              <span>{duck ? text.headRoll : text.strafe}</span>
                              {pointerButton('strafeRight', duck ? text.rollRight : text.strafeRight, <ArrowRight size={16} />, 'E')}
                            </div>
                          </>
                        ) : (
                          <div className={styles.showcaseInfo}>
                            <Play size={20} aria-hidden="true" />
                            <strong>{infoFor(model).demo}</strong>
                            <p>{infoFor(model).demoInfo}</p>
                          </div>
                        )}

                        {hasSpeedSlider && speedBounds && manual && (
                          <div className={styles.speedBlock}>
                            <div className={styles.gearRow} role="group" aria-label={text.gearLabel}>
                              {speedGears.map((gear, idx) => (
                                <button
                                  key={gear.id}
                                  type="button"
                                  className={styles.gearBtn}
                                  aria-pressed={activeGearId === gear.id}
                                  onMouseDown={event => event.preventDefault()}
                                  onClick={() => setSpeed(gear.value)}
                                >
                                  <span>{gear.label}</span>
                                  <kbd aria-hidden="true">{idx + 1}</kbd>
                                </button>
                              ))}
                            </div>
                            <label className={styles.speedLabel}>
                              {text.speed}
                              <output>{speed.toFixed(speedBounds[1] <= 0.4 ? 2 : 1)} m/s</output>
                              <input
                                type="range"
                                min={speedBounds[0]}
                                max={speedBounds[1]}
                                step={speedBounds[1] <= 0.4 ? '.01' : '.1'}
                                value={speed}
                                onChange={event => setSpeed(Number(event.target.value))}
                              />
                            </label>
                          </div>
                        )}

                        <div className={styles.drawerFieldRow}>
                          <label className={styles.rateLabel}>
                            <span>{text.rate}</span>
                            <select
                              disabled={!ready}
                              value={rate}
                              onChange={event => setRate(Number(event.target.value))}
                            >
                              <option value=".25">0.25×</option>
                              <option value=".5">0.5×</option>
                              <option value="1">1×</option>
                              <option value="1.5">1.5×</option>
                              <option value="2">2×</option>
                            </select>
                          </label>
                          <label className={styles.follow}>
                            <input type="checkbox" checked={follow} onChange={event => setFollow(event.target.checked)} />
                            <span>{text.follow}</span>
                          </label>
                        </div>

                        {arena !== 'open' && (
                          <div className={styles.missionCard}>
                            <div className={styles.missionHead}>
                              {currentArena.icon}
                              <strong>{currentArena.label}</strong>
                              <span>{text.challengePar} ≤{arenaSpec.parSec}s</span>
                            </div>
                            <p>{currentArena.desc}</p>
                            {ready && (
                              <div className={styles.missionFoot}>
                                <span>{completedIds.length}/{arenaSpec.targets.length} · {text.challengeScore} {score}</span>
                                <button type="button" onClick={reset}>{text.challengeReplay}</button>
                              </div>
                            )}
                          </div>
                        )}

                        {duck && (
                          <>
                            <p className={styles.manualNotice}>{text.duckNoPolicy}</p>
                            <label className={styles.follow}>
                              <input
                                type="checkbox"
                                disabled={!ready}
                                checked={sim.snapshot?.supported ?? true}
                                onChange={event => { stopInput(); sim.send({type: 'support', value: event.target.checked}); }}
                              />
                              <span>{text.support}</span>
                            </label>
                            <details className={styles.jointPanel}>
                              <summary>{text.jointControls} · 14</summary>
                              {sim.joints.map((joint, index) => (
                                <JointControl
                                  key={joint.name}
                                  joint={joint}
                                  label={text.jointNames[joint.name] ?? joint.name}
                                  value={sim.snapshot?.jointTargets?.[index] ?? 0}
                                  disabled={!ready || paused}
                                  onChange={value => sim.send({type: 'joint', index, value})}
                                />
                              ))}
                              {!ready && <p>{text.load}</p>}
                            </details>
                          </>
                        )}

                        <p id="simulation-controls-help" className={styles.drawerKeysHint}>
                          {duck ? text.duckKeys : isQuaddle ? text.quaddleKeys : text.keys}
                        </p>
                      </div>
                    )}

                    {labTab === 'info' && (
                      <div className={styles.drawerStack}>
                        <dl className={styles.telemetry} aria-label={text.telemetry}>
                          <div>
                            <dt>{text.time}</dt>
                            <dd>{(sim.snapshot?.time ?? 0).toFixed(1)} <small>s</small></dd>
                          </div>
                          <div>
                            <dt>{text.velocity}</dt>
                            <dd>{liveSpeed.toFixed(2)} <small>m/s</small></dd>
                          </div>
                          <div>
                            <dt>{text.position}</dt>
                            <dd>{(sim.snapshot?.position[0] ?? 0).toFixed(2)}, {(sim.snapshot?.position[1] ?? 0).toFixed(2)} <small>m</small></dd>
                          </div>
                        </dl>

                        <div className={styles.modelInfo}>
                          <h3>{text.about}</h3>
                          <p>{infoFor(model).about}</p>
                          <Link to={model.tutorial} className={styles.tutorialLink}>
                            {text.tutorial} →
                          </Link>
                        </div>

                        <p className={styles.drawerKeysHint}>{text.physicsNote}</p>
                      </div>
                    )}
                  </div>
                </aside>
              </div>
            )}
          </div>

          {/* BOTTOM VISUAL 7-ROBOT CHARACTER ROSTER DOCK */}
          <nav className={styles.rosterDock} aria-label={text.library}>
            <button
              type="button"
              className={styles.hangarTrigger}
              onClick={() => { setHangarOpen(true); playUiTick(soundEnabled, 640); }}
            >
              <LayoutGrid size={18} aria-hidden="true" />
              <strong>{text.hangarOpen}</strong>
              <span>{catalog.length}</span>
            </button>
            <div className={styles.rosterStrip}>
              {catalog.map(item => {
                const rm = ROBOT_META[item.id] ?? ROBOT_META.go2;
                const active = modelId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={styles.rosterCard}
                    aria-pressed={active}
                    onClick={() => selectRobot(item.id, false)}
                  >
                    <div className={styles.rosterThumbWrap}>
                      <img
                        src={`${sim.assetBase}thumbnails/${item.id}.webp`}
                        alt={item.name}
                        loading="lazy"
                        className={styles.rosterThumb}
                      />
                      <span className={styles.rosterHeight}>{rm.height}</span>
                    </div>
                    <div className={styles.rosterText}>
                      <strong>{item.name}</strong>
                      <small>{rm.specBadge}</small>
                    </div>
                  </button>
                );
              })}
            </div>
          </nav>
        </section>

        {/* FULL ROBOT HANGAR / GARAGE SHOWCASE MODAL */}
        {hangarOpen && (
          <div className={styles.hangarBackdrop} role="dialog" aria-modal="true" aria-label={text.hangarTitle} onClick={() => setHangarOpen(false)}>
            <div className={styles.hangarModal} onClick={e => e.stopPropagation()}>
              <div className={styles.hangarHead}>
                <div>
                  <h2>{text.hangarTitle}</h2>
                  <p>{text.hangarSubtitle}</p>
                </div>
                <div className={styles.hangarHeadRight}>
                  <div className={styles.hangarFilterRow} role="group" aria-label={text.library}>
                    <button type="button" aria-pressed={hangarFilter === 'all'} onClick={() => setHangarFilter('all')}>
                      {text.hangarAll} ({catalog.length})
                    </button>
                    <button type="button" aria-pressed={hangarFilter === 'quadruped'} onClick={() => setHangarFilter('quadruped')}>
                      {text.hangarQuadruped} ({catalog.filter(i => ROBOT_META[i.id]?.category === 'quadruped').length})
                    </button>
                    <button type="button" aria-pressed={hangarFilter === 'biped'} onClick={() => setHangarFilter('biped')}>
                      {text.hangarBiped} ({catalog.filter(i => ROBOT_META[i.id]?.category === 'biped').length})
                    </button>
                  </div>
                  <button type="button" className={styles.drawerClose} onClick={() => setHangarOpen(false)} aria-label={text.labDrawerClose}>
                    <X size={18} />
                  </button>
                </div>
              </div>

              <div className={styles.hangarGrid}>
                {filteredRoster.map(item => {
                  const rm = ROBOT_META[item.id] ?? ROBOT_META.go2;
                  const active = modelId === item.id;
                  return (
                    <article key={item.id} className={styles.hangarCard} data-active={active ? 'true' : undefined}>
                      <div className={styles.hangarImgWrap}>
                        <img
                          src={`${sim.assetBase}thumbnails/${item.id}.webp`}
                          alt={item.name}
                          className={styles.hangarImg}
                        />
                        <span className={styles.hangarCatPill}>
                          {rm.category === 'quadruped' ? text.catQuadrupedShort : text.catBipedShort}
                        </span>
                        <span className={styles.hangarHeightPill}>{rm.height}</span>
                      </div>
                      <div className={styles.hangarBody}>
                        <div className={styles.hangarTitleRow}>
                          <h3>{item.name}</h3>
                          <span>{rm.specBadge}</span>
                        </div>
                        <p>{infoFor(item).brief}</p>
                        <div className={styles.statList}>
                          <div className={styles.statRow}>
                            <span>{text.statSpeed}</span>
                            <div className={styles.statBar}><i style={{width: `${rm.stats.speed}%`}} /></div>
                          </div>
                          <div className={styles.statRow}>
                            <span>{text.statScale}</span>
                            <div className={styles.statBar}><i style={{width: `${rm.stats.scale}%`}} /></div>
                          </div>
                          <div className={styles.statRow}>
                            <span>{text.statAgility}</span>
                            <div className={styles.statBar}><i style={{width: `${rm.stats.agility}%`}} /></div>
                          </div>
                        </div>
                        <button
                          type="button"
                          className={active ? styles.hangarDeployActive : styles.hangarDeployBtn}
                          onClick={() => {
                            selectRobot(item.id, true);
                            setHangarOpen(false);
                          }}
                        >
                          <Play size={14} aria-hidden="true" />
                          <span>{active && ready ? text.hangarActive : text.hangarDeploy}</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Keep sr-only fallback description when drawer is closed so aria-describedby resolves */}
      {!labOpen && (
        <p id="simulation-controls-help" className={styles.srOnly}>
          {duck ? text.duckKeys : isQuaddle ? text.quaddleKeys : text.keys}
        </p>
      )}
      <p className={styles.footnote}>{text.physicsNote}</p>
    </main>
  );
}
