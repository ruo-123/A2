// Vela Drift — boot, fixed-step loop, ?shot= staging, __shotReady.
// The game is plain static files: canvas + ES modules, no network requests.

import { FIELD_W, FIELD_H } from './config.js';
import { createWorld, update } from './world.js';
import { render } from './render.js';
import { bindInput } from './input.js';
import { stageShot } from './shots.js';
import {
  sfxPickup, sfxScanStart, sfxScanDone, sfxDock, sfxSell, sfxDeny,
  sfxAlarm, sfxLand, sfxLaunch, sfxWin, sfxLose, sfxThrust, startAmbience,
} from './audio.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const ctx = canvas.getContext('2d');

// Fixed logical size; CSS scales the canvas to the window.
canvas.width = FIELD_W;
canvas.height = FIELD_H;

// ?shot=start|play|land|end&seed=N — deterministic staging for screenshots.
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed') || '20261206') || 20261206;

const world = createWorld(seed);
bindInput(canvas, world);

// Test hook: ?debug=1 exposes the world so automated playtests can read
// state (mode, fuel, cargo, log) without touching the game itself.
if (params.get('debug')) window.__vela = world;

let paints = 0; // staged shots report ready after 2 real paints

if (shot) {
  try {
    stageShot(world, shot);
  } catch (err) {
    // A bad shot name must fail loudly, not silently stage the title screen.
    console.error(err);
    document.title = `Vela Drift — shot error: ${err.message}`;
  }
}

/** Play the one sound the last action asked for, then clear it. */
function playPendingSound() {
  if (!world.sound) return;
  const name = world.sound;
  world.sound = null;
  if (name === 'pickup') sfxPickup();
  else if (name === 'scanStart') sfxScanStart();
  else if (name === 'scanDone') sfxScanDone();
  else if (name === 'dock') sfxDock();
  else if (name === 'sell') sfxSell();
  else if (name === 'deny') sfxDeny();
  else if (name === 'alarm') sfxAlarm();
  else if (name === 'land') sfxLand();
  else if (name === 'launch') sfxLaunch();
  else if (name === 'win') sfxWin();
  else if (name === 'lose') sfxLose();
}

/** Keep the screen-reader status line in step with the game. */
function updateStatus() {
  if (!status) return;
  if (world.mode === 'title') status.textContent = 'Vela Drift. Title screen. Click to begin the survey.';
  else if (world.mode === 'won') status.textContent = 'Survey complete! The Halcyon Reach is charted. Press R to fly again.';
  else if (world.mode === 'lost') status.textContent = 'Survey failed. Press R to try again.';
  else if (world.mode === 'landing') status.textContent = 'Landed. Click a resource node to harvest it.';
  else if (world.scan) status.textContent = `Scanning ${world.scan.progress * 100 | 0} percent.`;
  else status.textContent = `Flying. Fuel ${world.fuel | 0}, hull ${world.hull | 0}, charted ${world.charted.size} of 5.`;
}

// Ambience starts on the first gesture (browsers require one).
window.addEventListener('pointerdown', () => startAmbience(), { once: true });
window.addEventListener('keydown', () => startAmbience(), { once: true });

// Fixed-step loop: 60 updates/sec, render every frame.
let last = performance.now();
let acc = 0;
const STEP = 1000 / 60;
let lastThrustSfx = 0;

function frame(now) {
  const dt = Math.min(100, now - last);
  last = now;
  acc += dt;
  while (acc >= STEP) {
    update(world, STEP / 1000);
    playPendingSound();
    if (world.ship && world.ship.thrusting && world.time - lastThrustSfx > 0.28) {
      lastThrustSfx = world.time;
      sfxThrust();
    }
    acc -= STEP;
  }
  render(ctx, world);
  updateStatus();
  paints++;
  if (shot && paints >= 2 && !window.__shotReady) window.__shotReady = true;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
