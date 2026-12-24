import React, {useCallback, useEffect, useId, useMemo, useRef, useState} from 'react';
import useBaseUrl from '@docusaurus/useBaseUrl';
import {useColorMode} from '@docusaurus/theme-common';
import {
  Play, Pause, Square, RotateCcw, RotateCw, Compass, Gamepad2, CircleDot, Repeat, Trash2,
  Crosshair, Keyboard, Loader2, ArrowUp, ArrowDown, ArrowUpLeft, ArrowUpRight, ArrowDownLeft, ArrowDownRight,
} from 'lucide-react';
import {
  EYE_COLORS,
  EYE_COLOR_HEX,
  PetoiGamepadMapper,
  readBrowserGamepad,
  type EyeColorToken,
  type EyeMoodToken,
  type GamepadModel,
  type MacroStep,
} from '../../../codes/practices/quadruped/quaddle-mujoco/web/gamepad.mjs';
import type {createScene, Snapshot} from './scene';
import OledEyes from './OledEyes';
import {quaddleMessages} from './messages';
import styles from './styles.module.css';

type TabKey = 'pad' | 'gaits' | 'stunts' | 'macro';

export interface QuaddleSimulatorProps {
  defaultTab?: TabKey;
}

const PAD_8DIR = [
  'kwkL', 'kwkF', 'kwkR',
  'kvtL', 'kup', 'kvtR',
  'kbkL', 'kbkF', 'kbkR',
];

const PAD_META: Record<string, {icon: React.ReactNode; keycap?: string; isCenter?: boolean}> = {
  kwkL: {icon: <ArrowUpLeft size={15} aria-hidden="true" />},
  kwkF: {icon: <ArrowUp size={15} aria-hidden="true" />, keycap: 'W'},
  kwkR: {icon: <ArrowUpRight size={15} aria-hidden="true" />},
  kvtL: {icon: <RotateCcw size={14} aria-hidden="true" />, keycap: 'A'},
  kup: {icon: <Square size={12} aria-hidden="true" />, isCenter: true},
  kvtR: {icon: <RotateCw size={14} aria-hidden="true" />, keycap: 'D'},
  kbkL: {icon: <ArrowDownLeft size={15} aria-hidden="true" />},
  kbkF: {icon: <ArrowDown size={15} aria-hidden="true" />, keycap: 'S'},
  kbkR: {icon: <ArrowDownRight size={15} aria-hidden="true" />},
};

const CORE_POSTURES = ['kup', 'khi', 'krest', 'kpd', 'calib', 'krc'];

const PHASE1_COMBOS = [
  'kcrF', 'kcrL', 'kcrR',
  'ktrF', 'ktrL', 'ktrR',
  'ksideL', 'ksideR',
];

const PHASE2_GAITS = [
  'kpaceF', 'kbdF', 'ktiptoeF', 'kmarchF', 'kdragWkF', 'kslide',
  'kqFrontScoot', 'kbackScoot', 'kglide',
  'ktriCatF', 'ktriCatL', 'ktriCatR',
  'kvt2L', 'kvt2R', 'kqDance', 'kqStepHalf', 'kqStep',
];

const STUNTS = ['khds', 'kqBiped', 'kjumpSlide', 'kbf', 'kff', 'kflipRoll'];

const COMBO_TOKENS = new Set([...PHASE1_COMBOS, ...PHASE2_GAITS, ...STUNTS]);

export default function QuaddleSimulator({defaultTab = 'pad'}: QuaddleSimulatorProps) {
  const assetBase = useBaseUrl('/quaddle/');
  const {colorMode} = useColorMode();
  const dark = colorMode === 'dark';
  const m = quaddleMessages();
  const profileId = useId();
  const msgRef = useRef(m);
  msgRef.current = m;

  const host = useRef<HTMLDivElement>(null);
  const section = useRef<HTMLElement>(null);
  const worker = useRef<Worker | null>(null);
  const scene = useRef<ReturnType<typeof createScene> | null>(null);
  const darkRef = useRef(dark);
  darkRef.current = dark;

  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [error, setError] = useState('');
  const [state, setState] = useState<Snapshot | null>(null);
  const [suspended, setSuspended] = useState(false);
  const [focused, setFocused] = useState(false);
  const [tab, setTab] = useState<TabKey>(defaultTab);
  const [availableSkills, setAvailableSkills] = useState<Set<string>>(() => new Set());

  // Simulated OLED screen state
  const [eyeColor, setEyeColor] = useState<EyeColorToken>('vcb');
  const [eyeMood, setEyeMood] = useState<EyeMoodToken>('ves');
  const [listening, setListening] = useState(false);
  const [talking, setTalking] = useState(false);

  // Interactive right-stick body pose state
  const [pose, setPose] = useState<[number, number]>([0, 0]);
  const draggingPose = useRef(false);

  // Physical Web Gamepad API state
  const [gamepadModel, setGamepadModel] = useState<GamepadModel>('Q34B');
  const [gamepadName, setGamepadName] = useState<string | null>(null);
  const mapperRef = useRef<PetoiGamepadMapper>(new PetoiGamepadMapper('Q34B'));
  const wasConnectedRef = useRef(false);

  // 48-step macro recorder & Copy shortcut (works via mouse/touch AND physical gamepad)
  const [macroRecording, setMacroRecording] = useState(false);
  const [macroPlaying, setMacroPlaying] = useState(false);
  const [macroSteps, setMacroSteps] = useState<MacroStep[]>([]);
  const [lastCombo, setLastCombo] = useState<string | null>(null);
  const macroRecRef = useRef(false);
  const macroLastTimeRef = useRef(0);
  const macroTimersRef = useRef<number[]>([]);

  const clearMacroTimers = useCallback(() => {
    for (const id of macroTimersRef.current) window.clearTimeout(id);
    macroTimersRef.current = [];
  }, []);

  const stopMacroPlayback = useCallback(() => {
    clearMacroTimers();
    setMacroPlaying(false);
  }, [clearMacroTimers]);

  const sendSkill = useCallback((token: string, bodyPose: [number, number] = [0, 0], fromMacro = false) => {
    if (!worker.current) return;
    if (!fromMacro) stopMacroPlayback();
    worker.current.postMessage({type: 'skill', token, bodyPose});
    if (token !== 'body_pose') setPose([0, 0]);
    if (COMBO_TOKENS.has(token)) setLastCombo(token);
    if (!fromMacro && macroRecRef.current) {
      const now = performance.now() / 1000;
      setMacroSteps(prev => {
        if (prev.length >= 48) return prev;
        const delayS = prev.length ? Math.min(4.0, Math.max(0.25, now - macroLastTimeRef.current)) : 0;
        macroLastTimeRef.current = now;
        return [...prev, {delayS, token, bodyPose}];
      });
    }
  }, [stopMacroPlayback]);

  const toggleGyro = useCallback((nextValue?: boolean) => {
    if (!worker.current) return;
    const next = nextValue !== undefined ? nextValue : !(state?.gyroEnabled ?? true);
    worker.current.postMessage({type: 'gyro', value: next});
  }, [state?.gyroEnabled]);

  useEffect(() => {
    mapperRef.current = new PetoiGamepadMapper(gamepadModel);
  }, [gamepadModel]);

  useEffect(() => {
    scene.current?.setDark(dark);
  }, [dark]);

  useEffect(() => {
    if (!attempt) return;
    let disposed = false, localWorker: Worker | null = null;
    let localScene: ReturnType<typeof createScene> | null = null;
    let inView = true, lastUi = 0, lastMode = '', lastSkill: string | null | undefined = null, lastPaused = false;
    setStatus('loading'); setState(null); setError('');
    const fail = (message: string) => {
      if (disposed) return;
      setError(message); setStatus('error');
      localWorker?.terminate();
    };
    const visibility = () => {
      const visible = inView && !document.hidden;
      setSuspended(!visible);
      localWorker?.postMessage({type: 'visibility', value: visible});
      localScene?.setVisible(visible);
    };
    const observer = new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; visibility(); });
    if (section.current) observer.observe(section.current);
    document.addEventListener('visibilitychange', visibility);
    import('./scene').then(({createScene}) => {
      if (disposed || !host.current) return;
      localScene = createScene(host.current, () => fail(msgRef.current.webglLost), msgRef.current.canvasLabel, `${assetBase}backdrops/`);
      localScene.setDark(darkRef.current);
      scene.current = localScene;
      localWorker = new Worker(`${assetBase}worker.mjs?v=quaddle-skills-3`, {type: 'module'});
      worker.current = localWorker;
      localWorker.onerror = event => fail(event.message || msgRef.current.workerError);
      localWorker.onmessage = ({data}) => {
        try {
          if (disposed) return;
          if (data.type === 'error') { fail(data.message); return; }
          if (data.type === 'ready') {
            localScene!.load(data.geometry);
            setAvailableSkills(new Set(Array.isArray(data.skills) ? data.skills : []));
            setStatus('ready');
            visibility();
          }
          if (data.type === 'state') {
            localScene!.update(data);
            const now = performance.now();
            if (
              now - lastUi > 120 ||
              data.time === 0 ||
              data.mode !== lastMode ||
              data.skill !== lastSkill ||
              data.paused !== lastPaused
            ) {
              setState(data);
              lastUi = now;
              lastMode = data.mode;
              lastSkill = data.skill;
              lastPaused = data.paused;
            }
          }
        } catch (reason) { fail(String(reason)); }
      };
      visibility();
    }).catch(reason => fail(String(reason)));
    return () => {
      disposed = true;
      clearMacroTimers();
      observer.disconnect();
      document.removeEventListener('visibilitychange', visibility);
      localWorker?.terminate();
      localScene?.dispose();
      worker.current = null;
      scene.current = null;
    };
  }, [attempt, assetBase, clearMacroTimers]);

  // Web Gamepad API polling loop (real Bluetooth/USB Q34B / Q37 / BM769 / Standard controllers)
  useEffect(() => {
    if (status !== 'ready' || suspended || typeof navigator === 'undefined' || !navigator.getGamepads) return;
    let rafId = 0;
    const poll = () => {
      rafId = requestAnimationFrame(poll);
      const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : [];
      const activePad = pads[0] ?? null;
      const now = performance.now() / 1000;
      const mapper = mapperRef.current;

      if (activePad) {
        if (!wasConnectedRef.current) {
          wasConnectedRef.current = true;
          mapper.reconnect();
          setGamepadName(activePad.id || gamepadModel);
        }
        const inp = readBrowserGamepad(activePad, gamepadModel);
        const events = mapper.update(inp, now);
        for (const ev of events) {
          if (ev.source === 'screen') {
            const snap = mapper.screenSnapshot;
            setEyeColor(snap.colorToken);
            setEyeMood(snap.moodToken);
            setListening(snap.listening);
            setTalking(snap.talking);
          } else if (ev.token === 'gyro_toggle') {
            worker.current?.postMessage({type: 'gyro', value: mapper.gyroEnabled});
          } else if (ev.source === 'macro_state') {
            setMacroRecording(mapper.macroRecording);
            macroRecRef.current = mapper.macroRecording;
            setMacroPlaying(mapper.macroPlaying);
            setMacroSteps([...mapper.macroSteps]);
          } else if (ev.source !== 'scout_pad' && availableSkills.has(ev.token)) {
            worker.current?.postMessage({type: 'skill', token: ev.token, bodyPose: ev.bodyPose});
            if (ev.token === 'body_pose') setPose(ev.bodyPose);
            if (mapper.lastComboToken) setLastCombo(mapper.lastComboToken);
            if (mapper.macroRecording) setMacroSteps([...mapper.macroSteps]);
          }
        }
      } else if (wasConnectedRef.current) {
        wasConnectedRef.current = false;
        setGamepadName(null);
        const events = mapper.disconnect(now);
        setMacroRecording(false);
        macroRecRef.current = false;
        setMacroPlaying(false);
        setMacroSteps([]);
        for (const ev of events) {
          if (availableSkills.has(ev.token)) {
            worker.current?.postMessage({type: 'skill', token: ev.token, bodyPose: [0, 0]});
          }
        }
      }
    };
    rafId = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(rafId);
  }, [status, suspended, gamepadModel, availableSkills]);

  // Keyboard shortcuts when simulator container has focus
  const pressedKeys = useRef<Set<string>>(new Set());
  const resolveMoveKey = useCallback(() => {
    const k = pressedKeys.current;
    const up = k.has('KeyW') || k.has('ArrowUp');
    const down = k.has('KeyS') || k.has('ArrowDown');
    const left = k.has('KeyA') || k.has('ArrowLeft');
    const right = k.has('KeyD') || k.has('ArrowRight');
    const sl = k.has('KeyQ');
    const sr = k.has('KeyE');
    if (sl && !sr) return 'ksideL';
    if (sr && !sl) return 'ksideR';
    if (up && left) return 'kwkL';
    if (up && right) return 'kwkR';
    if (up) return 'kwkF';
    if (down && left) return 'kbkL';
    if (down && right) return 'kbkR';
    if (down) return 'kbkF';
    if (left) return 'kvtL';
    if (right) return 'kvtR';
    return null;
  }, []);

  const handleKeyDown = useCallback((event: React.KeyboardEvent<HTMLElement>) => {
    if (status !== 'ready') return;
    const tag = (event.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    const moveCodes = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
    if (moveCodes.has(event.code)) {
      event.preventDefault();
      if (!pressedKeys.current.has(event.code)) {
        pressedKeys.current.add(event.code);
        const tok = resolveMoveKey();
        if (tok && availableSkills.has(tok)) sendSkill(tok);
      }
      return;
    }
    if (event.repeat) return;
    const quick: Record<string, string> = {
      KeyH: 'khi',
      KeyX: 'krest',
      KeyP: 'kpd',
      KeyG: 'krc',
      KeyC: 'calib',
    };
    if (quick[event.code] && availableSkills.has(quick[event.code])) {
      event.preventDefault();
      sendSkill(quick[event.code]);
    } else if (event.code === 'KeyO') {
      event.preventDefault();
      toggleGyro();
    } else if (event.code === 'KeyR') {
      event.preventDefault();
      stopMacroPlayback();
      worker.current?.postMessage({type: 'reset'});
      scene.current?.resetView();
      setPose([0, 0]);
    } else if (event.code === 'Space' && tag !== 'BUTTON') {
      event.preventDefault();
      worker.current?.postMessage({type: 'pause', value: !state?.paused});
    }
  }, [status, availableSkills, resolveMoveKey, sendSkill, toggleGyro, stopMacroPlayback, state?.paused]);

  const handleKeyUp = useCallback((event: React.KeyboardEvent<HTMLElement>) => {
    if (!pressedKeys.current.has(event.code)) return;
    pressedKeys.current.delete(event.code);
    if (status !== 'ready') return;
    const tok = resolveMoveKey();
    sendSkill(tok ?? 'kup');
  }, [status, resolveMoveKey, sendSkill]);

  const releaseMoveKeys = useCallback(() => {
    if (!pressedKeys.current.size) return;
    pressedKeys.current.clear();
    if (status === 'ready') sendSkill('kup');
  }, [status, sendSkill]);

  useEffect(() => {
    if (status === 'ready') section.current?.focus({preventScroll: true});
    else setFocused(false);
  }, [status]);

  useEffect(() => {
    const onHidden = () => { if (document.hidden) releaseMoveKeys(); };
    window.addEventListener('blur', releaseMoveKeys);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      window.removeEventListener('blur', releaseMoveKeys);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, [releaseMoveKeys]);

  // Interactive 2D body-pose pointer handling
  const applyPosePointer = useCallback((clientX: number, clientY: number, el: HTMLDivElement) => {
    const rect = el.getBoundingClientRect();
    const rx = Math.max(-1, Math.min(1, ((clientX - rect.left) / rect.width) * 2 - 1));
    const ry = Math.max(-1, Math.min(1, 1 - ((clientY - rect.top) / rect.height) * 2));
    const next: [number, number] = [Number(rx.toFixed(2)), Number(ry.toFixed(2))];
    setPose(next);
    if (status === 'ready' && availableSkills.has('body_pose')) {
      sendSkill('body_pose', next);
    }
  }, [status, availableSkills, sendSkill]);

  // Macro controls
  const toggleRecord = () => {
    if (macroRecording) {
      macroRecRef.current = false;
      setMacroRecording(false);
    } else {
      stopMacroPlayback();
      setMacroSteps([]);
      macroLastTimeRef.current = performance.now() / 1000;
      macroRecRef.current = true;
      setMacroRecording(true);
    }
  };

  const togglePlayMacro = () => {
    if (macroPlaying) {
      stopMacroPlayback();
      return;
    }
    if (!macroSteps.length || status !== 'ready') return;
    macroRecRef.current = false;
    setMacroRecording(false);
    setMacroPlaying(true);
    clearMacroTimers();
    let accMs = 0;
    macroSteps.forEach((step, idx) => {
      accMs += idx === 0 ? 0 : Math.round(step.delayS * 1000);
      const tid = window.setTimeout(() => {
        sendSkill(step.token, step.bodyPose, true);
        if (idx === macroSteps.length - 1) setMacroPlaying(false);
      }, accMs);
      macroTimersRef.current.push(tid);
    });
  };

  const ready = status === 'ready';
  const activeToken = state?.skill ?? (state?.mode === 'walk' ? 'walk (gait.json)' : 'stand');
  const supineBlocked = state?.recoveryStatus === 'unreachable_supine';

  const statusText = useMemo(() => {
    if (!ready) return m.statusIdle;
    if (suspended) return m.statusSuspended;
    if (supineBlocked) return m.statusSupineLimit;
    if (state?.paused) return m.statusPaused;
    if (state?.skill) {
      const label = m.skills[state.skill] ?? state.skill;
      return `${m.statusSkillPrefix}${label} (${state.skill})`;
    }
    return state?.mode === 'walk' ? m.statusWalking : m.statusStanding;
  }, [ready, suspended, supineBlocked, state?.paused, state?.skill, state?.mode, m]);

  const renderSkillButton = (token: string, variant: 'default' | 'pad' = 'default') => {
    const label = m.skills[token] ?? token;
    const supported = !ready || availableSkills.has(token);
    const active = ready && state?.skill === token && !state?.paused;
    const padMeta = variant === 'pad' ? PAD_META[token] : undefined;
    return (
      <button
        key={token}
        type="button"
        className={`${styles.skillBtn} ${variant === 'pad' ? styles.padSkillBtn : ''} ${padMeta?.isCenter ? styles.padCenterBtn : ''}`}
        disabled={!ready || !supported}
        aria-pressed={active}
        onClick={() => sendSkill(token)}
      >
        {padMeta?.keycap && <kbd className={styles.padKeycap} aria-hidden="true">{padMeta.keycap}</kbd>}
        {padMeta?.icon && <span className={styles.padIcon}>{padMeta.icon}</span>}
        <span className={styles.skillLabel}>{label}</span>
        <span className={styles.skillToken}>{token}</span>
      </button>
    );
  };

  const moodButtons: {token: EyeMoodToken; label: string}[] = [
    {token: 'ves', label: m.moodNormal},
    {token: 'veH', label: m.moodHappy},
    {token: 'veP', label: m.moodSquint},
    {token: 'veS', label: m.moodSad},
  ];

  return (
    <section
      ref={section}
      className={styles.simulator}
      aria-label={m.sectionLabel}
      tabIndex={0}
      onFocus={() => setFocused(true)}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setFocused(false);
          releaseMoveKeys();
        }
      }}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
    >
      <header className={styles.header}>
        <div className={styles.headerText}>
          <span className={styles.eyebrow}>{m.eyebrow}</span>
          <strong>{m.heading}</strong>
        </div>
        <div className={styles.headerRight}>
          {gamepadName && (
            <span className={`${styles.badge} ${styles.badgeConnected}`}>
              <Gamepad2 size={13} aria-hidden="true" />
              {gamepadModel}
            </span>
          )}
          <span className={styles.badge}>{m.badge}</span>
        </div>
      </header>

      <div className={styles.stage}>
        <div ref={host} className={styles.canvas} />
        {ready && (
          <>
            <div className={styles.stagePills}>
              <span className={styles.stagePill} role="status">
                <span
                  className={styles.liveDot}
                  data-state={supineBlocked ? 'warn' : state?.paused || suspended ? 'paused' : 'live'}
                  aria-hidden="true"
                />
                <span>{statusText}</span>
              </span>
              {macroRecording && (
                <span className={`${styles.stagePill} ${styles.stagePillRec}`}>
                  REC {macroSteps.length}/48
                </span>
              )}
            </div>
            <OledEyes
              colorToken={eyeColor}
              moodToken={eyeMood}
              listening={listening}
              talking={talking}
              activeToken={state?.skill ?? (state?.mode === 'walk' ? 'kwkF' : 'kup')}
            />
            <div className={styles.hint} data-focused={focused || undefined}>
              <span className={styles.hintDot} aria-hidden="true" />
              <span>{focused ? m.stageHintFocused : m.stageHint}</span>
            </div>
            <div className={styles.stageTools}>
              <button
                type="button"
                className={styles.stageToolBtn}
                onClick={() => scene.current?.resetView()}
                aria-label={m.resetViewBtn}
                title={m.resetViewBtn}
              >
                <Crosshair size={16} aria-hidden="true" />
              </button>
            </div>
          </>
        )}
        {status !== 'ready' && (
          <div className={styles.cover} role="status">
            <div className={styles.coverMark} aria-hidden="true">
              {status === 'loading' ? (
                <Loader2 size={28} className={styles.spinner} />
              ) : (
                <svg viewBox="0 0 80 38" className={styles.coverEyes}>
                  <rect x={2} y={2} width={76} height={34} rx={9} fill="#111824" stroke="rgba(117,184,255,0.45)" strokeWidth={1.6} />
                  <rect x={18} y={10} width={14} height={18} rx={5.5} fill="#5aa9ff" />
                  <rect x={48} y={10} width={14} height={18} rx={5.5} fill="#5aa9ff" />
                </svg>
              )}
            </div>
            <strong>{status === 'loading' ? m.loadingTitle : status === 'error' ? m.errorTitle : m.idleTitle}</strong>
            <p>{status === 'error' ? error : m.idleDesc}</p>
            {status !== 'loading' && (
              <button type="button" className={styles.coverCta} onClick={() => setAttempt(value => value + 1)}>
                <Play size={16} aria-hidden="true" />
                {status === 'error' ? m.reloadBtn : m.loadBtn}
              </button>
            )}
            {status === 'idle' && <small>{m.idleSize}</small>}
          </div>
        )}
      </div>

      <div className={styles.transportBar}>
        <div className={styles.controls} role="group" aria-label={m.controlsGroup}>
          <button
            type="button"
            disabled={!ready}
            aria-pressed={ready && !state?.skill && state?.mode === 'walk' && !state?.paused}
            onClick={() => {
              stopMacroPlayback();
              worker.current?.postMessage({type: 'mode', mode: 'walk'});
            }}
          >
            <Play size={15} aria-hidden="true" />
            {m.walkBtn}
          </button>
          <button
            type="button"
            disabled={!ready}
            aria-pressed={ready && ((!state?.skill && state?.mode === 'stand') || state?.skill === 'kup') && !state?.paused}
            onClick={() => {
              stopMacroPlayback();
              worker.current?.postMessage({type: 'mode', mode: 'stand'});
              setPose([0, 0]);
            }}
          >
            <Square size={14} aria-hidden="true" />
            {m.standBtn}
          </button>
          <button
            type="button"
            disabled={!ready}
            aria-pressed={!!state?.paused}
            onClick={() => worker.current?.postMessage({type: 'pause', value: !state?.paused})}
          >
            <Pause size={15} aria-hidden="true" />
            {state?.paused ? m.resumeBtn : m.pauseBtn}
          </button>
          <button
            type="button"
            disabled={!ready}
            onClick={() => {
              stopMacroPlayback();
              worker.current?.postMessage({type: 'reset'});
              scene.current?.resetView();
              setPose([0, 0]);
            }}
          >
            <RotateCcw size={15} aria-hidden="true" />
            {m.resetBtn}
          </button>
        </div>
        <button
          type="button"
          className={styles.gyroToggle}
          disabled={!ready}
          aria-pressed={ready && (state?.gyroEnabled ?? true)}
          onClick={() => toggleGyro()}
        >
          <Compass size={15} aria-hidden="true" />
          {(state?.gyroEnabled ?? true) ? m.gyroOn : m.gyroOff}
        </button>
      </div>

      {supineBlocked && (
        <p className={`${styles.status} ${styles.statusWarn}`} role="alert">
          {statusText}
        </p>
      )}

      <dl className={styles.metrics}>
        <div>
          <dt>{m.metricTime}</dt>
          <dd>{(state?.time ?? 0).toFixed(1)} <small>s</small></dd>
        </div>
        <div>
          <dt>{m.metricSkill}</dt>
          <dd>{activeToken}</dd>
        </div>
        <div>
          <dt>{m.metricDistance}</dt>
          <dd>{(-(state?.position[1] ?? 0)).toFixed(2)} <small>m</small></dd>
        </div>
        <div>
          <dt>{m.metricSpeed}</dt>
          <dd>{(state?.speed ?? 0).toFixed(3)} <small>m/s</small></dd>
        </div>
        <div>
          <dt>{m.metricAttitude}</dt>
          <dd>
            {(state?.pitchDeg ?? 0).toFixed(1)}° / {(state?.rollDeg ?? 0).toFixed(1)}°
          </dd>
        </div>
      </dl>

      <div className={styles.deck}>
        <div className={styles.tabBar} role="tablist" aria-label={m.tabNavLabel}>
          {([
            ['pad', m.tabPad],
            ['gaits', m.tabGaits],
            ['stunts', m.tabStunts],
            ['macro', m.tabMacro],
          ] as [TabKey, string][]).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              className={styles.tabBtn}
              aria-selected={tab === key}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className={styles.tabPanel} role="tabpanel">
          {tab === 'pad' && (
            <div className={styles.padLayout}>
              <div className={styles.padCard}>
                <h4 className={styles.groupTitle}>{m.pad8Title}</h4>
                <div className={styles.padGrid}>
                  {PAD_8DIR.map(tok => renderSkillButton(tok, 'pad'))}
                </div>
              </div>
              <div className={styles.padCard}>
                <h4 className={styles.groupTitle}>{m.posturesTitle}</h4>
                <div className={styles.postureGrid}>
                  {CORE_POSTURES.map(tok => renderSkillButton(tok))}
                </div>
              </div>
              <div className={`${styles.padCard} ${styles.poseWrap}`}>
                <h4 className={styles.groupTitle}>{m.bodyPoseTitle}</h4>
                <div
                  className={styles.posePad}
                  role="application"
                  aria-label={m.bodyPoseTitle}
                  onPointerDown={e => {
                    if (!ready) return;
                    draggingPose.current = true;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    applyPosePointer(e.clientX, e.clientY, e.currentTarget);
                  }}
                  onPointerMove={e => {
                    if (!draggingPose.current || !ready) return;
                    applyPosePointer(e.clientX, e.clientY, e.currentTarget);
                  }}
                  onPointerUp={() => { draggingPose.current = false; }}
                  onPointerCancel={() => { draggingPose.current = false; }}
                >
                  <span className={styles.poseRing} aria-hidden="true" />
                  <span
                    className={styles.poseDot}
                    style={{left: `${(pose[0] + 1) * 50}%`, top: `${(1 - pose[1]) * 50}%`}}
                  />
                </div>
                <span className={styles.poseCoords}>
                  X {pose[0].toFixed(2)} · Y {pose[1].toFixed(2)}
                </span>
                <span className={styles.poseHint}>{m.bodyPoseHint}</span>
                <button
                  type="button"
                  className={`${styles.actionBtn} ${styles.centerBtn}`}
                  disabled={!ready}
                  onClick={() => {
                    setPose([0, 0]);
                    sendSkill('kup');
                  }}
                >
                  {m.centerBtn}
                </button>
              </div>
            </div>
          )}

          {tab === 'gaits' && (
            <>
              <div className={styles.sectionBlock}>
                <h4 className={styles.groupTitle}>{m.phase1CombosTitle}</h4>
                <div className={styles.skillGrid}>
                  {PHASE1_COMBOS.map(tok => renderSkillButton(tok))}
                </div>
              </div>
              <div className={styles.sectionBlock}>
                <h4 className={styles.groupTitle}>{m.phase2GaitsTitle}</h4>
                <div className={styles.skillGrid}>
                  {PHASE2_GAITS.map(tok => renderSkillButton(tok))}
                </div>
              </div>
            </>
          )}

          {tab === 'stunts' && (
            <>
              <div className={styles.sectionBlock}>
                <h4 className={styles.groupTitle}>{m.stuntsTitle}</h4>
                <p className={styles.noteBox}>{m.stuntsNote}</p>
                <div className={styles.skillGrid}>
                  {STUNTS.map(tok => renderSkillButton(tok))}
                </div>
              </div>
              <div className={styles.sectionBlock}>
                <h4 className={styles.groupTitle}>{m.oledTitle}</h4>
                <div className={styles.oledControls}>
                  <div className={styles.swatchRow} role="group" aria-label={m.oledColorsLabel}>
                    {EYE_COLORS.map(tok => (
                      <button
                        key={tok}
                        type="button"
                        className={styles.swatchBtn}
                        style={{backgroundColor: EYE_COLOR_HEX[tok]}}
                        title={tok}
                        aria-label={tok}
                        aria-pressed={eyeColor === tok}
                        onClick={() => setEyeColor(tok)}
                      />
                    ))}
                  </div>
                  <div className={styles.actionRow} role="group" aria-label={m.oledMoodsLabel}>
                    {moodButtons.map(btn => (
                      <button
                        key={btn.token}
                        type="button"
                        className={styles.actionBtn}
                        aria-pressed={eyeMood === btn.token}
                        onClick={() => setEyeMood(btn.token)}
                      >
                        {btn.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      className={styles.actionBtn}
                      aria-pressed={listening}
                      onClick={() => setListening(v => !v)}
                    >
                      {m.oledListenBtn}
                    </button>
                    <button
                      type="button"
                      className={styles.actionBtn}
                      aria-pressed={talking}
                      onClick={() => setTalking(v => !v)}
                    >
                      {m.oledTalkBtn}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {tab === 'macro' && (
            <>
              <div className={styles.sectionBlock}>
                <h4 className={styles.groupTitle}>{m.gamepadTitle}</h4>
                <p className={styles.noteBox}>
                  {gamepadName ? `${m.gamepadConnected}${gamepadName}` : m.gamepadDisconnected}
                </p>
                <div className={styles.actionRow}>
                  <label htmlFor={profileId} style={{fontSize: '0.78rem', fontWeight: 600}}>
                    {m.gamepadProfile}
                  </label>
                  <select
                    id={profileId}
                    className={styles.selectInput}
                    value={gamepadModel}
                    onChange={e => setGamepadModel(e.target.value as GamepadModel)}
                  >
                    <option value="Q34B">Q34B / Standard</option>
                    <option value="Q37">Q37 (Swap A↔B, X↔Y)</option>
                    <option value="BM769">BM769</option>
                  </select>
                </div>
                <p className={styles.caption} style={{padding: '8px 0 0'}}>
                  {m.gamepadQ37Hint}
                </p>
              </div>

              <div className={styles.sectionBlock}>
                <h4 className={styles.groupTitle}>{m.macroTitle} ({macroSteps.length}/48)</h4>
                <div className={styles.actionRow}>
                  <button
                    type="button"
                    className={styles.actionBtn}
                    disabled={!ready}
                    aria-pressed={macroRecording}
                    onClick={toggleRecord}
                  >
                    <CircleDot size={15} aria-hidden="true" />
                    {macroRecording ? m.macroStopRec : m.macroRecord}
                  </button>
                  <button
                    type="button"
                    className={styles.actionBtn}
                    disabled={!ready || !macroSteps.length}
                    aria-pressed={macroPlaying}
                    onClick={togglePlayMacro}
                  >
                    <Play size={15} aria-hidden="true" />
                    {macroPlaying ? m.macroStopPlay : m.macroPlay}
                  </button>
                  <button
                    type="button"
                    className={styles.actionBtn}
                    disabled={!macroSteps.length}
                    onClick={() => {
                      stopMacroPlayback();
                      setMacroSteps([]);
                    }}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                    {m.macroClear}
                  </button>
                  <button
                    type="button"
                    className={styles.actionBtn}
                    disabled={!ready || !lastCombo}
                    onClick={() => lastCombo && sendSkill(lastCombo)}
                  >
                    <Repeat size={15} aria-hidden="true" />
                    {m.macroCopy}{lastCombo ? ` (${lastCombo})` : ''}
                  </button>
                </div>
                {macroSteps.length > 0 ? (
                  <div className={styles.macroTimeline}>
                    {macroSteps.map((step, i) => (
                      <span key={`${step.token}-${i}`} className={styles.macroPill}>
                        {i + 1}. {step.token}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className={styles.caption} style={{padding: '8px 0 0'}}>{m.macroEmpty}</p>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      <footer className={styles.footer}>
        <p className={styles.keyboardNote}>
          <Keyboard size={14} className={styles.keyboardIcon} aria-hidden="true" />
          <span>{m.keyboardHint}</span>
        </p>
        <p className={styles.caption}>{m.caption}</p>
      </footer>
    </section>
  );
}
