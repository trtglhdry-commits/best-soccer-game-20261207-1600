// Entry point: the fixed-timestep loop, the phase machine (title,
// play, goal, halftime, fulltime) and the screenshot poses (?shot=).
// Gameplay reads only fixed-step state; wall-clock time drives the
// loop and cosmetic animation only.

import { CANVAS_W, CANVAS_H, STEP, DEFAULT_SEED } from './config.js';
import { createMatch, startMatch, stepMatch, poseForShot, PHASE } from './world.js';
import { createInput, bindInput, clearEdges } from './input.js';
import { render, initCrowd } from './render.js';
import { ensureAudio, toggleMute, playKick, playPass, playGoal, playWhistle, playBounce } from './audio.js';

const canvas = document.getElementById('game');
const g = canvas.getContext('2d');

// HiDPI: keep the 1280x720 logical size, render sharp on retina screens.
function fitCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = CANVAS_W * dpr;
  canvas.height = CANVAS_H * dpr;
  canvas.style.width = `${CANVAS_W}px`;
  canvas.style.height = `${CANVAS_H}px`;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
}
fitCanvas();
window.addEventListener('resize', fitCanvas);

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed') || DEFAULT_SEED) >>> 0;
const shot = params.get('shot') || '';

const match = createMatch(seed);
match.autopilot = params.get('autopilot') === '1';
const input = createInput();
initCrowd(seed);

// Sound effects follow match events (the events list is drained here).
let lastEventCount = 0;
function drainEvents() {
  while (lastEventCount < match.events.length) {
    const e = match.events[lastEventCount++];
    if (e === 'bounce') playBounce();
    else if (e.startsWith('GOAL')) playGoal();
    else if (e === 'HALF TIME' || e === 'FULL TIME') playWhistle(true);
  }
}

// Track action edges so a pass or a shot plays its sound once.
let prevPasses = 0;
let prevShots = 0;
function drainStats() {
  if (match.stats.passes > prevPasses) { playPass(); prevPasses = match.stats.passes; }
  if (match.stats.shots > prevShots) { playKick(0.8); prevShots = match.stats.shots; }
}

bindInput(
  input,
  canvas,
  () => ensureAudio(),
  (code) => {
    if (code === 'KeyM') toggleMute();
    if (code === 'Enter' || code === 'Space') {
      if (match.phase === PHASE.TITLE) {
        ensureAudio();
        startMatch(match);
        playWhistle(false);
      }
    }
    if (code === 'KeyR') {
      if (match.phase === PHASE.FULLTIME || match.phase === PHASE.TITLE) {
        startMatch(match);
        playWhistle(false);
      }
    }
  },
);

// Screenshot poses: ?shot=title|play|goal|end renders one posed frame
// of the game's own code, no input needed, for the maker screenshots.
if (shot !== '') {
  poseForShot(match, shot);
  render(g, match, 1.2);
} else {
  // The live game: fixed 60 Hz steps, render each animation frame.
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    const frameMs = Math.min(now - last, 250); // cap the spiral of death
    last = now;
    acc += frameMs;
    while (acc >= STEP * 1000) {
      stepMatch(match, input);
      clearEdges(input);
      acc -= STEP * 1000;
    }
    drainEvents();
    drainStats();
    render(g, match, now / 1000);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

// Expose the match for deterministic tests and the QA harness: a test
// can drive the simulation step by step without a browser clock.
window.__sundown = {
  match,
  step: (n) => {
    for (let i = 0; i < n; i++) {
      stepMatch(match, input);
      clearEdges(input);
    }
  },
  start: () => startMatch(match),
};
