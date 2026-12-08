// Synthesised sound: every effect is an oscillator or filtered noise,
// so the game ships no audio files. The AudioContext is created only
// after the first user gesture (browsers block autoplay otherwise).

let ctx = null;
let muted = false;
let crowdGain = null;

export function isMuted() {
  return muted;
}

export function toggleMute() {
  muted = !muted;
  if (crowdGain) crowdGain.gain.value = muted ? 0 : 0.05;
  return muted;
}

// Create (or resume) the audio context. Call from a user gesture.
export function ensureAudio() {
  if (typeof window === 'undefined') return;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    startCrowdBed();
  }
  if (ctx.state === 'suspended') ctx.resume();
}

function tone(freq, dur, type, vol, slideTo) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noiseBurst(dur, vol, filterFreq) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = filterFreq;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.start(t0);
}

// A low crowd bed: looped filtered noise, quiet until a goal lifts it.
function startCrowdBed() {
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * 0.4;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 420;
  crowdGain = ctx.createGain();
  crowdGain.gain.value = muted ? 0 : 0.05;
  src.connect(filter).connect(crowdGain).connect(ctx.destination);
  src.start();
}

// The thump of a boot on the ball.
export function playKick(power) {
  noiseBurst(0.08, 0.25 + power * 0.4, 900);
  tone(140, 0.09, 'sine', 0.3, 60);
}

// A short pass tick.
export function playPass() {
  tone(520, 0.07, 'triangle', 0.18, 700);
}

// The crowd roars and the whistle blows twice: a goal.
export function playGoal() {
  noiseBurst(1.6, 0.5, 1200);
  tone(880, 0.25, 'square', 0.12);
  setTimeout(() => tone(880, 0.4, 'square', 0.12), 260);
}

// One referee whistle blast.
export function playWhistle(long) {
  tone(2200, long ? 0.7 : 0.25, 'square', 0.1);
  tone(2350, long ? 0.7 : 0.25, 'square', 0.06);
}

// A soft bounce when the ball lands from a lifted shot.
export function playBounce() {
  tone(180, 0.06, 'sine', 0.15, 90);
}
