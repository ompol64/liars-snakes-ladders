let ctx: AudioContext | null = null;
const MUTE_KEY = "lsl_muted";

export function isMuted(): boolean {
  try { return localStorage.getItem(MUTE_KEY) === "1"; } catch { return false; }
}
export function setMuted(muted: boolean) {
  try { localStorage.setItem(MUTE_KEY, muted ? "1" : "0"); } catch {}
}
export function toggleMuted(): boolean {
  const next = !isMuted();
  setMuted(next);
  return next;
}
function getCtx(): AudioContext | null {
  if (isMuted()) return null;
  if (typeof window === "undefined") return null;
  const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
  if (!AC) return null;
  if (!ctx) ctx = new AC();
  return ctx;
}
export function unlockAudio() {
  const c = getCtx();
  if (c && c.state === "suspended") c.resume().catch(() => {});
}

function tone(freq: number, dur: number, type: OscillatorType = "sine", gain = 0.15, start = 0) {
  const c = getCtx();
  if (!c) return;
  const t = c.currentTime + start;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur);
}

export function playRoll() {
  for (let i = 0; i < 4; i++) tone(220 + i * 60, 0.06, "square", 0.08, i * 0.05);
  tone(180, 0.15, "triangle", 0.18, 0.22);
}
export function playClaim(isWinning: boolean) {
  tone(660, 0.12, "sine", 0.16);
  if (isWinning) tone(880, 0.18, "sine", 0.18, 0.1);
}
export function playCap() {
  tone(120, 0.25, "sawtooth", 0.22);
  tone(900, 0.12, "square", 0.18, 0.05);
}
export function playPass() { tone(330, 0.08, "sine", 0.1); }
export function playLiarCaught() {
  tone(440, 0.12, "sine", 0.16);
  tone(330, 0.12, "sine", 0.16, 0.12);
  tone(220, 0.2, "sine", 0.16, 0.24);
}
export function playFalseCap() {
  tone(523, 0.12, "sine", 0.16);
  tone(659, 0.12, "sine", 0.16, 0.12);
  tone(784, 0.18, "sine", 0.16, 0.24);
}
export function playLadder() {
  [523, 659, 784, 988].forEach((f, i) => tone(f, 0.12, "sine", 0.16, i * 0.1));
}
export function playSnake() {
  const c = getCtx(); if (!c) return;
  const o = c.createOscillator(); const g = c.createGain();
  o.type = "sawtooth";
  o.frequency.setValueAtTime(600, c.currentTime);
  o.frequency.exponentialRampToValueAtTime(120, c.currentTime + 0.4);
  g.gain.setValueAtTime(0.16, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.4);
  o.connect(g).connect(c.destination);
  o.start(); o.stop(c.currentTime + 0.4);
}
export function playShieldBlock() { tone(1046, 0.18, "sine", 0.18); }
export function playWin() {
  [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.25, "sine", 0.18, i * 0.12));
}
export function playTick() { tone(1000, 0.05, "square", 0.1); }
export function playReaction() { tone(800, 0.06, "sine", 0.1); }
