// Lightweight Web Audio API synthesized sound effects for SimulationLab.
// Zero external asset downloads; fails silently when AudioContext is unavailable or muted.

let ctx: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      ctx = new AudioCtx();
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

function tone(
  ac: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  gainPeak: number,
  type: OscillatorType = 'sine',
  freqEnd?: number,
) {
  const now = ac.currentTime + startOffset;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (freqEnd !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + Math.min(0.014, duration * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ac.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playGateChime(enabled: boolean, comboIndex = 0) {
  if (!enabled) return;
  const ac = getContext();
  if (!ac) return;
  const base = 523.25 * Math.pow(1.06, Math.min(comboIndex, 8)); // C5 rising gently per checkpoint
  tone(ac, base, 0, 0.14, 0.08, 'triangle');
  tone(ac, base * 1.498, 0.065, 0.2, 0.09, 'sine');
}

export function playCourseClear(enabled: boolean) {
  if (!enabled) return;
  const ac = getContext();
  if (!ac) return;
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((freq, i) => {
    tone(ac, freq, i * 0.075, 0.28, 0.09, i === notes.length - 1 ? 'triangle' : 'sine');
  });
}

export function playPushWhoosh(enabled: boolean) {
  if (!enabled) return;
  const ac = getContext();
  if (!ac) return;
  tone(ac, 190, 0, 0.16, 0.11, 'sine', 62);
  tone(ac, 320, 0.01, 0.1, 0.04, 'triangle', 110);
}

export function playUiTick(enabled: boolean, pitch = 640) {
  if (!enabled) return;
  const ac = getContext();
  if (!ac) return;
  tone(ac, pitch, 0, 0.065, 0.045, 'sine', pitch * 1.12);
}
