// Vela Drift — all sound, synthesized with WebAudio. No audio files.
// Every effect is built from oscillators / filtered noise at call time, so the
// game loads nothing over the network and plays fully offline.

let actx = null; // AudioContext, created lazily on the first user gesture.
let master = null; // Master gain (mute lives here).
let muted = false;
let ambienceNodes = null; // { src, gain } for the deep-space loop, or null.

/** Create (or return) the audio context. Safe to call before any gesture; it just stays suspended. */
export function ensureAudio() {
  if (actx) {
    if (actx.state === 'suspended') actx.resume().catch(() => {});
    return actx;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  actx = new AC();
  master = actx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(actx.destination);
  return actx;
}

/** Mute / unmute everything. Returns the new muted state. */
export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export function isMuted() { return muted; }

/** Short decaying tone. `type` is an oscillator type, `slideTo` an optional end frequency. */
function tone({ freq = 440, slideTo = null, dur = 0.12, type = 'sine', vol = 0.25, delay = 0 }) {
  if (!ensureAudio()) return;
  const t0 = actx.currentTime + delay;
  const osc = actx.createOscillator();
  const gain = actx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t0 + dur);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

/** Filtered noise burst (thruster hiss, scrapes, whooshes). */
function noiseBurst({ dur = 0.3, vol = 0.2, freq = 1200, q = 1, slideTo = null, delay = 0, type = 'bandpass' }) {
  if (!ensureAudio()) return;
  const t0 = actx.currentTime + delay;
  const len = Math.max(1, Math.floor(actx.sampleRate * dur));
  const buf = actx.createBuffer(1, len, actx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = actx.createBufferSource();
  src.buffer = buf;
  const filter = actx.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(freq, t0);
  if (slideTo !== null) filter.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  filter.Q.value = q;
  const gain = actx.createGain();
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(gain).connect(master);
  src.start(t0);
  src.stop(t0 + dur + 0.05);
}

// ---- named effects (the names world.js / input.js call) ----

export function sfxClick() { tone({ freq: 660, slideTo: 520, dur: 0.06, type: 'triangle', vol: 0.18 }); }
export function sfxPickup() {
  tone({ freq: 523, dur: 0.1, type: 'sine', vol: 0.22 });
  tone({ freq: 784, dur: 0.16, type: 'sine', vol: 0.22, delay: 0.07 });
}
export function sfxScanStart() {
  tone({ freq: 880, dur: 0.09, type: 'sine', vol: 0.16 });
  tone({ freq: 1174, dur: 0.09, type: 'sine', vol: 0.16, delay: 0.1 });
}
export function sfxScanDone() {
  [660, 880, 1108].forEach((f, i) => tone({ freq: f, dur: 0.18, type: 'triangle', vol: 0.2, delay: i * 0.08 }));
}
export function sfxDock() {
  tone({ freq: 220, slideTo: 160, dur: 0.25, type: 'triangle', vol: 0.2 });
  noiseBurst({ dur: 0.2, vol: 0.1, freq: 300, slideTo: 180 });
}
export function sfxSell() {
  [784, 988, 1175].forEach((f, i) => tone({ freq: f, dur: 0.12, type: 'sine', vol: 0.2, delay: i * 0.06 }));
}
export function sfxDeny() { tone({ freq: 180, slideTo: 120, dur: 0.18, type: 'square', vol: 0.12 }); }
export function sfxAlarm() {
  tone({ freq: 520, slideTo: 380, dur: 0.22, type: 'sawtooth', vol: 0.16 });
  tone({ freq: 520, slideTo: 380, dur: 0.22, type: 'sawtooth', vol: 0.16, delay: 0.28 });
}
export function sfxLand() {
  noiseBurst({ dur: 0.5, vol: 0.18, freq: 500, slideTo: 120, q: 0.8 });
  tone({ freq: 140, slideTo: 70, dur: 0.3, type: 'sine', vol: 0.2, delay: 0.1 });
}
export function sfxLaunch() {
  noiseBurst({ dur: 0.7, vol: 0.22, freq: 300, slideTo: 2800, q: 0.8 });
}
export function sfxWin() {
  // Rising arpeggio: C – E – G – C – E.
  [523, 659, 784, 1047, 1319].forEach((f, i) => tone({ freq: f, dur: 0.3, type: 'triangle', vol: 0.22, delay: i * 0.1 }));
}
export function sfxLose() {
  [392, 330, 262, 196].forEach((f, i) => tone({ freq: f, dur: 0.35, type: 'sine', vol: 0.2, delay: i * 0.16 }));
}
export function sfxThrust() {
  noiseBurst({ dur: 0.18, vol: 0.07, freq: 900, slideTo: 500, q: 0.6 });
}

/** Quiet looping deep-space drone: low filtered noise breathing slowly. Call once after the first gesture. */
export function startAmbience() {
  if (!ensureAudio() || ambienceNodes) return;
  const len = actx.sampleRate * 2;
  const buf = actx.createBuffer(1, len, actx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02; // leaky integrator: soft brown noise
    data[i] = last * 3.5;
  }
  const src = actx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const filter = actx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 220;
  const gain = actx.createGain();
  gain.gain.value = 0.04;
  const lfo = actx.createOscillator();
  lfo.frequency.value = 0.07; // one slow swell every ~14 s
  const lfoGain = actx.createGain();
  lfoGain.gain.value = 0.02;
  lfo.connect(lfoGain).connect(gain.gain);
  src.connect(filter).connect(gain).connect(master);
  src.start();
  lfo.start();
  ambienceNodes = { src, gain, lfo };
}
