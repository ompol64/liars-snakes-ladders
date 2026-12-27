const MUTE_KEY = "lsl_muted";

let ctx: AudioContext | null = null;
let muted = false;

try {
  muted = localStorage.getItem(MUTE_KEY) === "1";
} catch {
  muted = false;
}

function getCtx(): AudioContext | null {
  if (muted) return null;
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    ctx = new AudioCtor();
  }
  if (ctx.state === "suspended") {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

export function unlockAudio(): void {
  getCtx();
}

export function isMuted(): boolean {
  return muted;
}

export function toggleMuted(): boolean {
  muted = !muted;
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    // Ignore storage errors
  }
  return muted;
}

function voice(
  c: AudioContext,
  opts: {
    freq: number;
    endFreq?: number;
    type?: OscillatorType;
    start?: number;
    dur: number;
    gain: number;
  },
): void {
  const t0 = c.currentTime + (opts.start ?? 0);
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = opts.type ?? "sine";
  osc.frequency.setValueAtTime(Math.max(40, opts.freq), t0);
  if (opts.endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, opts.endFreq), t0 + opts.dur);
  }
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(opts.gain, t0 + Math.min(0.014, opts.dur * 0.25));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.dur);
  osc.connect(g);
  g.connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + opts.dur + 0.02);
}

function noiseBurst(
  c: AudioContext,
  opts: { start?: number; dur: number; gain: number; freq: number; endFreq?: number; q?: number },
): void {
  const length = Math.max(1, Math.floor(c.sampleRate * opts.dur));
  const buf = c.createBuffer(1, length, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  }
  const src = c.createBufferSource();
  src.buffer = buf;

  const filter = c.createBiquadFilter();
  filter.type = "bandpass";
  const t0 = c.currentTime + (opts.start ?? 0);
  filter.frequency.setValueAtTime(opts.freq, t0);
  if (opts.endFreq !== undefined) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, opts.endFreq), t0 + opts.dur);
  }
  filter.Q.setValueAtTime(opts.q ?? 2.2, t0);

  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(opts.gain, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.dur);

  src.connect(filter);
  filter.connect(g);
  g.connect(c.destination);
  src.start(t0);
}

export function playRoll(): void {
  const c = getCtx();
  if (!c) return;
  const delays = [0, 0.055, 0.115, 0.18, 0.25];
  delays.forEach((d, idx) => {
    const pitch = 680 + idx * 55 + Math.random() * 90;
    noiseBurst(c, { start: d, dur: 0.04, gain: 0.09, freq: pitch, q: 3.4 });
    voice(c, { freq: 240 + idx * 24, endFreq: 130, type: "triangle", start: d, dur: 0.05, gain: 0.055 });
  });
  voice(c, { freq: 180, endFreq: 95, type: "sine", start: 0.31, dur: 0.09, gain: 0.11 });
}

export function playClaim(isWinning: boolean): void {
  const c = getCtx();
  if (!c) return;
  if (isWinning) {
    voice(c, { freq: 392, type: "triangle", start: 0, dur: 0.22, gain: 0.13 });
    voice(c, { freq: 587.33, type: "sine", start: 0.09, dur: 0.32, gain: 0.15 });
    voice(c, { freq: 783.99, type: "sine", start: 0.18, dur: 0.38, gain: 0.11 });
  } else {
    voice(c, { freq: 523.25, type: "triangle", dur: 0.14, gain: 0.12 });
    voice(c, { freq: 1046.5, type: "sine", dur: 0.08, gain: 0.035 });
  }
}

export function playCap(): void {
  const c = getCtx();
  if (!c) return;
  voice(c, { freq: 135, endFreq: 52, type: "sine", dur: 0.28, gain: 0.22 });
  noiseBurst(c, { dur: 0.11, gain: 0.12, freq: 920, endFreq: 260, q: 1.5 });
  voice(c, { freq: 329.63, endFreq: 311.13, type: "triangle", start: 0.02, dur: 0.24, gain: 0.11 });
  voice(c, { freq: 493.88, endFreq: 466.16, type: "triangle", start: 0.03, dur: 0.22, gain: 0.07 });
}

export function playPass(): void {
  const c = getCtx();
  if (!c) return;
  voice(c, { freq: 290, endFreq: 195, type: "sine", dur: 0.085, gain: 0.075 });
  noiseBurst(c, { dur: 0.035, gain: 0.03, freq: 460, q: 1.4 });
}

export function playLiarCaught(): void {
  const c = getCtx();
  if (!c) return;
  voice(c, { freq: 340, endFreq: 260, type: "triangle", start: 0, dur: 0.17, gain: 0.14 });
  voice(c, { freq: 255, endFreq: 185, type: "triangle", start: 0.16, dur: 0.18, gain: 0.14 });
  voice(c, { freq: 190, endFreq: 112, type: "triangle", start: 0.32, dur: 0.34, gain: 0.15 });
}

export function playFalseCap(): void {
  const c = getCtx();
  if (!c) return;
  voice(c, { freq: 587.33, type: "sine", start: 0, dur: 0.2, gain: 0.12 });
  voice(c, { freq: 880, type: "sine", start: 0.07, dur: 0.26, gain: 0.12 });
  voice(c, { freq: 1174.66, type: "triangle", start: 0.15, dur: 0.32, gain: 0.08 });
}

export function playLadder(): void {
  const c = getCtx();
  if (!c) return;
  const notes = [523.25, 587.33, 659.25, 783.99, 1046.5];
  notes.forEach((freq, i) => {
    voice(c, { freq, type: "triangle", start: i * 0.065, dur: 0.22, gain: 0.1 });
    voice(c, { freq: freq * 2, type: "sine", start: i * 0.065, dur: 0.12, gain: 0.025 });
  });
}

export function playSnake(): void {
  const c = getCtx();
  if (!c) return;
  voice(c, { freq: 520, endFreq: 145, type: "sine", dur: 0.42, gain: 0.12 });
  voice(c, { freq: 260, endFreq: 85, type: "triangle", dur: 0.42, gain: 0.06 });
  noiseBurst(c, { dur: 0.36, gain: 0.07, freq: 2600, endFreq: 750, q: 2.8 });
}

export function playShieldBlock(): void {
  const c = getCtx();
  if (!c) return;
  voice(c, { freq: 1046.5, endFreq: 1318.5, type: "sine", dur: 0.24, gain: 0.13 });
  voice(c, { freq: 1567.98, type: "triangle", start: 0.04, dur: 0.32, gain: 0.08 });
}

export function playWin(): void {
  const c = getCtx();
  if (!c) return;
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((freq, i) => {
    voice(c, { freq, type: "triangle", start: i * 0.09, dur: 0.55, gain: 0.13 });
  });
  voice(c, { freq: 523.25, type: "sine", start: 0.36, dur: 0.72, gain: 0.08 });
  voice(c, { freq: 659.25, type: "sine", start: 0.36, dur: 0.72, gain: 0.08 });
  voice(c, { freq: 783.99, type: "sine", start: 0.36, dur: 0.72, gain: 0.08 });
  voice(c, { freq: 1046.5, type: "sine", start: 0.36, dur: 0.78, gain: 0.1 });
}

export function playTick(): void {
  const c = getCtx();
  if (!c) return;
  voice(c, { freq: 760, endFreq: 520, type: "triangle", dur: 0.038, gain: 0.075 });
  noiseBurst(c, { dur: 0.018, gain: 0.035, freq: 1400, q: 4.5 });
}

export function playReaction(): void {
  const c = getCtx();
  if (!c) return;
  voice(c, { freq: 440, endFreq: 760, type: "sine", dur: 0.085, gain: 0.07 });
}
