import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import Link from '@docusaurus/Link';
import {useColorMode} from '@docusaurus/theme-common';
import {
  ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Play, Pause, RotateCcw, Crosshair,
  Gamepad2, Clapperboard, Box, Maximize2, Square, Wind, Loader2,
  Flag, Mountain, Trophy, Sparkles, Compass, Zap,
  Building2, Trees, Sunset, MoonStar,
} from 'lucide-react';
import catalog from '@site/simulation/models.json';
import {buildArena, type ArenaId} from '@site/simulation/runtime/arenas.mjs';
import type {EyeColorToken, EyeMoodToken} from '../../../codes/practices/quadruped/quaddle-mujoco/web/gamepad.mjs';
import type {QuaddleComboId} from '../../../codes/practices/quadruped/quaddle-mujoco/web/combos.mjs';
import OledEyes from '../QuaddleSimulator/OledEyes';
import QuaddleSkillDeck from './QuaddleSkillDeck';
import {BACKDROP_THEMES, type BackdropId} from './backdrops';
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

const BEST_STORAGE_KEY = 'simulation-lab-best-v1';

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
  return <label className={styles.jointControl}><span>{label}</span><output>{degrees.toFixed(0)}°</output>
    <input type="range" min={joint.min * 180 / Math.PI} max={joint.max * 180 / Math.PI} step="1" value={degrees} disabled={disabled}
      onPointerDown={() => { editing.current = true; }} onPointerUp={() => { editing.current = false; }} onPointerCancel={() => { editing.current = false; }}
      onKeyDown={() => { editing.current = true; }} onKeyUp={() => { editing.current = false; }} onBlur={() => { editing.current = false; }}
      onChange={event => { const next = Number(event.target.value); setDegrees(next); onChange(next * Math.PI / 180); }} />
  </label>;
}

export default function SimulationLab() {
  const text = messages();
  const [modelId, setModelId] = useState(catalog[0].id);
  const model = catalog.find(item => item.id === modelId)!;
  const [mode, setMode] = useState<Mode>('manual');
  const [arena, setArena] = useState<ArenaId>('open');
  const [speed, setSpeed] = useState(.6);
  const [rate, setRate] = useState(1);
  const [follow, setFollow] = useState(true);
  const {colorMode} = useColorMode();
  const [backdrop, setBackdrop] = useState<BackdropId>(() => (colorMode === 'dark' ? 'night-observatory' : 'studio-lab'));
  const prevColorMode = useRef(colorMode);
  useEffect(() => {
    if (prevColorMode.current !== colorMode) {
      prevColorMode.current = colorMode;
      setBackdrop(colorMode === 'dark' ? 'night-observatory' : 'studio-lab');
    }
  }, [colorMode]);
  const sim = useSimulation(model.id, arena, model.cameraDistance, mode, backdrop, text.canvas);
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
    {id: 'studio-lab', label: text.backdropStudio, icon: <Building2 size={13} aria-hidden="true" />},
    {id: 'alpine-park', label: text.backdropAlpine, icon: <Trees size={13} aria-hidden="true" />},
    {id: 'sunset-track', label: text.backdropSunset, icon: <Sunset size={13} aria-hidden="true" />},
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

    // Start stopwatch on first user command, active skill, showcase run, or post-settle motion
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
    }

    setScore(prev => prev + gained);
    flashSeq.current += 1;
    setCaptureFlash({text: `+${gained}`, seq: flashSeq.current});
    if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setCaptureFlash(null), 1100);
  }, [ready, arena, paused, sim.snapshot, arenaSpec, pressed.length, manual, model.id, sim.scene]);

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
    if (ready && manual) arenaRef.current?.focus({preventScroll: true});
    else if (!ready) setKeyboardFocused(false);
  }, [ready, manual, modelId, arena]);
  useEffect(() => { commandRef.current(pressed); }, [speed]);
  useEffect(() => { if (ready) { sim.send({type: 'rate', value: rate}); sim.scene.current?.setFollow(follow); } }, [ready, rate, follow]);

  const chooseMode = (value: Mode) => { if (duck && value === 'showcase') return; stopInput(true); setMode(value); };
  const reset = () => {
    stopInput(true);
    sim.send({type: 'reset'});
    sim.scene.current?.resetView();
    resetChallenge();
    if (ready && manual) arenaRef.current?.focus({preventScroll: true});
  };
  const togglePause = () => { stopInput(); sim.send({type: 'pause', value: !paused}); };
  const applyPush = () => {
    if (!ready || paused || !canPush) return;
    const dirs: [number, number][] = [[0, 1], [0, -1], [1, 0], [-1, 0]];
    const dir = dirs[pushStep.current++ % dirs.length];
    const mag = ('pushSpeed' in model && typeof model.pushSpeed === 'number') ? model.pushSpeed : .5;
    sim.send({type: 'push', value: [dir[0] * mag, dir[1] * mag]});
  };
  const sendQuaddleSkill = useCallback((token: string, bodyPose: [number, number] = [0, 0]) => {
    if (!ready || paused || !isQuaddle) return;
    if (!manual) setMode('manual');
    keys.current.clear();
    pointers.current.clear();
    setPressed([]);
    sim.send({type: 'skill', token, bodyPose});
  }, [ready, paused, isQuaddle, manual, sim]);

  const sendQuaddleCombo = useCallback((comboId: QuaddleComboId) => {
    if (!ready || paused || !isQuaddle) return;
    if (!manual) setMode('manual');
    keys.current.clear();
    pointers.current.clear();
    setPressed([]);
    sim.send({type: 'combo', id: comboId});
  }, [ready, paused, isQuaddle, manual, sim]);

  const toggleQuaddleGyro = useCallback(() => {
    if (!ready || !isQuaddle) return;
    sim.send({type: 'gyro', value: !(sim.snapshot?.gyroEnabled ?? true)});
  }, [ready, isQuaddle, sim]);

  const toggleQuaddleResidual = useCallback(() => {
    if (!ready || !isQuaddle) return;
    sim.send({type: 'residual', value: !(sim.snapshot?.residualEnabled ?? true)});
  }, [ready, isQuaddle, sim]);

  const pointerButton = (direction: string, label: string, icon: React.ReactNode, key: string) => (
    <button type="button" className={styles.direction} aria-label={label} title={label} aria-pressed={pressed.includes(direction)} disabled={!ready || paused || !manual}
      onMouseDown={event => event.preventDefault()}
      onPointerDown={event => {
        if (event.button !== 0) return;
        event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId);
        pointers.current.set(event.pointerId, direction); syncInput(true);
      }}
      onPointerUp={event => { pointers.current.delete(event.pointerId); syncInput(true); }}
      onPointerCancel={event => { pointers.current.delete(event.pointerId); syncInput(true); }}
      onLostPointerCapture={event => { pointers.current.delete(event.pointerId); syncInput(true); }}
      onKeyDown={event => { if ([' ', 'Enter'].includes(event.key)) { event.preventDefault(); pointers.current.set(-1, direction); syncInput(true); } }}
      onKeyUp={event => { if ([' ', 'Enter'].includes(event.key)) { event.preventDefault(); pointers.current.delete(-1); syncInput(true); } }}
      onBlur={() => stopInput()}>
      {icon}<kbd aria-hidden="true">{key}</kbd>
    </button>
  );

  const handleWorkspaceKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const tag = (event.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (event.code === 'Space' && !event.repeat && ready && tag !== 'BUTTON' && tag !== 'A') {
      event.preventDefault(); togglePause(); return;
    }
    if (event.code === 'KeyR' && !event.repeat && ready) { event.preventDefault(); reset(); return; }
    if (event.code === 'KeyP' && !event.repeat && ready && !paused && canPush) { event.preventDefault(); applyPush(); return; }
    if (hasSpeedSlider && !event.repeat && ready && manual) {
      if (event.code === 'Digit1' && speedGears[0]) { event.preventDefault(); setSpeed(speedGears[0].value); return; }
      if (event.code === 'Digit2' && speedGears[1]) { event.preventDefault(); setSpeed(speedGears[1].value); return; }
      if (event.code === 'Digit3' && speedGears[2]) { event.preventDefault(); setSpeed(speedGears[2].value); return; }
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

  return (
    <main className={styles.lab}>
      <header className={styles.heading}><div><p className={styles.eyebrow}>MUJOCO LAB</p><h1>{text.title}</h1><p>{text.subtitle}</p></div><span className={styles.localBadge}>{text.browser}</span></header>
      <div
        ref={workspace}
        className={styles.workspace}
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
        <aside className={styles.library} aria-label={text.library}>
          <div className={styles.sectionTitle}><h2>{text.library}</h2><span>{catalog.length}</span></div>
          <div className={styles.modelList}>
            {catalog.map(item => <button key={item.id} type="button" className={styles.model} aria-pressed={modelId === item.id} onClick={() => { stopInput(true); setModelId(item.id); setSpeed(item.demoCommand[0] || .4); if (item.kind === 'manual') setMode('manual'); }}>
              <span className={styles.modelGlyph}><Box size={25} aria-hidden="true" /></span>
              <strong>{item.name}</strong><span>{item.kind === 'policy' ? text.trained : item.kind === 'hybrid' ? text.hybrid : item.kind === 'manual' ? text.manualOnly : text.controller}</span>
              <small>{infoFor(item).brief}</small>
            </button>)}
          </div>
          <p className={styles.libraryNote}>{text.libraryNote}</p>
        </aside>
        <section className={styles.experiment} aria-label={model.name}>
          <div className={styles.topbar}>
            <div className={styles.modeSwitch} role="group" aria-label={text.mode}>
              <button type="button" aria-pressed={manual} onClick={() => chooseMode('manual')}><Gamepad2 size={16} aria-hidden="true" />{text.manual}</button>
              <button type="button" aria-pressed={!manual} disabled={duck} title={duck ? text.duckNoPolicy : undefined} onClick={() => chooseMode('showcase')}><Clapperboard size={16} aria-hidden="true" />{text.showcase}</button>
            </div>
            <div className={styles.arenaSwitch} role="group" aria-label={text.arenaLabel}>
              {arenaOptions.map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={arena === opt.id}
                  title={opt.desc}
                  onClick={() => { stopInput(true); setArena(opt.id); }}
                >
                  {opt.icon}
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>
          <div ref={sim.surface} className={styles.stage}>
            <div ref={arenaRef} className={styles.arena} tabIndex={ready && manual ? 0 : -1} role="group" aria-label={text.keyboardArea} aria-describedby="simulation-controls-help"
              onPointerDown={() => { if (ready && manual) arenaRef.current?.focus({preventScroll: true}); }}>
              <div ref={sim.host} className={styles.canvas} />
            </div>
            {ready && <>
              <div className={styles.stageStatus}><span className={styles.liveDot} data-paused={paused || sim.suspended} />{sim.suspended ? text.suspended : paused ? text.paused : manual ? text.manual : text.showcase}</div>
              {arena !== 'open' && (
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
              {finishTime !== null && arena !== 'open' && (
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
              <div className={styles.viewTools}>
                <button type="button" onClick={() => sim.scene.current?.resetView()} aria-label={text.resetCamera} title={text.resetCamera}><Crosshair size={18} /></button>
                <button type="button" onClick={() => {
                  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
                  else workspace.current?.requestFullscreen?.().then(() => arenaRef.current?.focus({preventScroll: true})).catch(() => {});
                }} aria-label={text.fullscreen} title={text.fullscreen}><Maximize2 size={18} /></button>
              </div>
              {isQuaddle && (
                <div className={styles.quaddleOledWrap}>
                  <OledEyes
                    colorToken={eyeColor}
                    moodToken={eyeMood}
                    listening={listening}
                    talking={talking}
                    activeToken={sim.snapshot?.skill ?? 'kup'}
                  />
                </div>
              )}
              <p className={styles.stageHint} data-focused={manual && keyboardFocused ? 'true' : undefined}>
                {manual && <span className={styles.hintDot} aria-hidden="true" />}
                <span>{manual ? (keyboardFocused ? text.keyboardReadyHint : text.focusHint) : text.cameraHint}</span>
              </p>
            </>}
            {sim.status !== 'ready' && <div className={styles.cover} role="status">
              <div className={styles.coverBg} aria-hidden="true" style={{backgroundImage: `url("${sim.assetBase}backdrops/${BACKDROP_THEMES[backdrop].file}")`}} />
              {sim.status === 'loading' ? <Loader2 size={38} strokeWidth={1.6} className={styles.spinner} aria-hidden="true" /> : <Box size={42} strokeWidth={1.3} aria-hidden="true" />}
              <h2>{sim.status === 'loading' ? text.loading : sim.status === 'error' ? text.error : text.welcome}</h2>
              <p>{sim.status === 'error' ? text.errorHint : description}</p>
              {sim.status !== 'loading' && <button type="button" className={styles.primary} onClick={sim.start}><Play size={17} aria-hidden="true" />{sim.status === 'error' ? text.retry : text.load}</button>}
              <small>{text.download}</small>
              {sim.status === 'error' && <details><summary>{text.errorDetails}</summary><pre>{sim.error}</pre></details>}
            </div>}
          </div>
          <div className={styles.transport}>
            <div className={styles.transportActions}>
              <button type="button" disabled={!ready} onClick={togglePause}>{paused ? <Play size={16} /> : <Pause size={16} />}{paused ? text.resume : text.pause}</button>
              <button type="button" disabled={!ready} onClick={reset}><RotateCcw size={16} />{text.reset}</button>
              {canPush && <button type="button" disabled={!ready || paused} onClick={applyPush} title={text.pushTitle}><Wind size={16} />{text.push}</button>}
            </div>
            <div className={styles.backdropSwitch} role="group" aria-label={text.backdropLabel}>
              {backdropOptions.map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={backdrop === opt.id}
                  onMouseDown={event => event.preventDefault()}
                  onClick={() => {
                    setBackdrop(opt.id);
                    if (ready && manual) arenaRef.current?.focus({preventScroll: true});
                  }}
                >
                  {opt.icon}
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
            <label>{text.rate}<select disabled={!ready} value={rate} onChange={event => setRate(Number(event.target.value))}><option value=".25">0.25×</option><option value=".5">0.5×</option><option value="1">1×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></label>
          </div>
          <dl className={styles.telemetry} aria-label={text.telemetry}>
            <div><dt>{text.time}</dt><dd>{(sim.snapshot?.time ?? 0).toFixed(1)} <small>s</small></dd></div>
            <div><dt>{text.velocity}</dt><dd>{(sim.snapshot?.speed ?? 0).toFixed(2)} <small>m/s</small></dd></div>
            <div><dt>{text.position}</dt><dd>{(sim.snapshot?.position[0] ?? 0).toFixed(2)}, {(sim.snapshot?.position[1] ?? 0).toFixed(2)} <small>m</small></dd></div>
          </dl>
          {isQuaddle && (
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
        </section>
        <aside className={styles.panel} aria-label={text.controls}>
          <h2>{manual ? text.manual : text.showcase}</h2>
          <p id="simulation-controls-help">{description}</p>
          {manual ? <>
            <div className={styles.pad} role="group" aria-label={text.directionPad}>
              <span />{pointerButton('forward', duck ? text.headUp : text.forward, <ArrowUp size={20} />, 'W')}<span />
              {pointerButton('left', duck ? text.headLeft : text.left, <ArrowLeft size={20} />, 'A')}
              <button type="button" className={styles.stop} disabled={!ready || paused} onMouseDown={event => event.preventDefault()} onClick={() => stopInput(true)} aria-label={text.stop} title={text.stop}><Square size={14} /></button>
              {pointerButton('right', duck ? text.headRight : text.right, <ArrowRight size={20} />, 'D')}
              <span />{pointerButton('back', duck ? text.headDown : text.back, <ArrowDown size={20} />, 'S')}<span />
            </div>
            <div className={styles.strafe}>
              {pointerButton('strafeLeft', duck ? text.rollLeft : text.strafeLeft, <ArrowLeft size={18} />, 'Q')}
              <span>{duck ? text.headRoll : text.strafe}</span>
              {pointerButton('strafeRight', duck ? text.rollRight : text.strafeRight, <ArrowRight size={18} />, 'E')}
            </div>
            <p className={styles.small}>{duck ? text.duckKeys : isQuaddle ? text.quaddleKeys : text.keys}</p>
            {hasSpeedSlider && speedBounds && (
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
          </> : <div className={styles.showcaseInfo}><Play size={22} aria-hidden="true" /><strong>{infoFor(model).demo}</strong><p>{infoFor(model).demoInfo}</p></div>}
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
          {duck && <>
            <p className={styles.manualNotice}>{text.duckNoPolicy}</p>
            <label className={styles.follow}><input type="checkbox" disabled={!ready} checked={sim.snapshot?.supported ?? true} onChange={event => { stopInput(); sim.send({type: 'support', value: event.target.checked}); }} />{text.support}</label>
            <details className={styles.jointPanel}><summary>{text.jointControls} · 14</summary>
              {sim.joints.map((joint, index) => <JointControl key={joint.name} joint={joint} label={text.jointNames[joint.name] ?? joint.name} value={sim.snapshot?.jointTargets?.[index] ?? 0} disabled={!ready || paused}
                onChange={value => sim.send({type: 'joint', index, value})} />)}
              {!ready && <p>{text.load}</p>}
            </details>
          </>}
          <label className={styles.follow}><input type="checkbox" checked={follow} onChange={event => setFollow(event.target.checked)} />{text.follow}</label>
          <div className={styles.modelInfo}><h3>{text.about}</h3><p>{infoFor(model).about}</p><Link to={model.tutorial}>{text.tutorial} →</Link></div>
        </aside>
      </div>
      <p className={styles.footnote}>{text.physicsNote}</p>
    </main>
  );
}
