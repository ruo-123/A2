// Vela Drift — pointer + keyboard input. Clicks land on buttons first,
// then on bodies (select / set course), then on empty space (set course).
// Keys steer the ship, scan, land, dock, mute and restart.

import { FIELD_W, FIELD_H, MAP_X, MAP_Y, MAP_W, MAP_H } from './config.js';
import { TITLE, PLAYING, LANDING, WON, LOST } from './world.js';
import {
  startGame, setCourse, setCourseToBody, startScan, tryLand, openDock, dock, launch,
  harvestNode, bodyAt, nearestBodyInRange, bodyInRange,
} from './world.js';
import { bodyById } from './story.js';
import { ensureAudio, toggleMute, sfxClick } from './audio.js';

/** Buttons the renderer draws and input tests, rebuilt every frame. */
export const buttons = []; // { id, x, y, w, h, action }

/** Register a clickable button for this frame (render.js calls this). */
export function addButton(id, x, y, w, h, action) {
  buttons.push({ id, x, y, w, h, action });
}

/** Convert a pointer event to logical canvas coordinates (canvas is 1280x720). */
function toLogical(canvas, e) {
  const r = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - r.left) / r.width) * FIELD_W,
    y: ((e.clientY - r.top) / r.height) * FIELD_H,
  };
}

function buttonAt(x, y) {
  for (let i = buttons.length - 1; i >= 0; i--) {
    const b = buttons[i];
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
  }
  return null;
}

/** Bind pointer + keyboard handlers to the canvas. */
export function bindInput(canvas, world) {
  canvas.addEventListener('pointermove', (e) => {
    const p = toLogical(canvas, e);
    world.hoverBody = world.mode === PLAYING ? bodyAt(world, p.x, p.y) : null;
  });

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    ensureAudio();
    world.clicks++;
    const p = toLogical(canvas, e);

    // A button always wins over the world beneath it.
    const b = buttonAt(p.x, p.y);
    if (b) {
      sfxClick();
      b.action();
      return;
    }

    if (world.mode === TITLE) { startGame(world); return; }
    if (world.mode === WON || world.mode === LOST) { startGame(world); return; }

    if (world.mode === LANDING) {
      // Click a surface node to harvest it.
      if (world.landing) {
        for (let i = 0; i < world.landing.nodes.length; i++) {
          const n = world.landing.nodes[i];
          if (!n.taken && Math.hypot(p.x - n.x, p.y - n.y) <= 30) { harvestNode(world, i); return; }
        }
      }
      return;
    }

    if (world.mode !== PLAYING) return;

    // Clicking a body selects it and flies toward it.
    const body = bodyAt(world, p.x, p.y);
    if (body) {
      world.selectedBody = body.id;
      setCourseToBody(world, body);
      return;
    }
    // Clicking empty space sets a course there.
    if (p.x >= MAP_X && p.x <= MAP_X + MAP_W && p.y >= MAP_Y && p.y <= MAP_Y + MAP_H) {
      world.selectedBody = null;
      setCourse(world, p.x, p.y);
    }
  });

  window.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) e.preventDefault();
    if (e.repeat) return;
    ensureAudio();
    world.keys[key] = true;

    if (key === 'm') { toggleMute(); return; }

    if (world.mode === TITLE) {
      if (key === 'enter' || key === ' ') startGame(world);
      return;
    }
    if (world.mode === WON || world.mode === LOST) {
      if (key === 'r' || key === 'enter' || key === ' ') startGame(world);
      return;
    }
    if (world.mode === LANDING) {
      if (key === 'l' || key === 'escape') launch(world);
      return;
    }
    if (world.mode !== PLAYING) return;

    if (key === 'escape') {
      world.dockOpen = false;
      world.selectedBody = null;
      world.autopilot = null;
      return;
    }
    if (key === 'e') {
      const near = nearestBodyInRange(world);
      if (near && near.kind === 'station') openDock(world);
      else startScan(world);
      return;
    }
    if (key === 'l') { tryLand(world); return; }
    if (key === ' ') { // brake
      world.ship.vx *= 0.2;
      world.ship.vy *= 0.2;
      world.autopilot = null;
      return;
    }
    // Dock panel shortcuts.
    if (world.dockOpen) {
      if (key === '1') dock(world, 'refuel');
      else if (key === '2') dock(world, 'repair');
      else if (key === '3') dock(world, 'sell');
      return;
    }
    // Any thrust key cancels the autopilot.
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
      world.autopilot = null;
    }
  });

  window.addEventListener('keyup', (e) => {
    world.keys[e.key.toLowerCase()] = false;
  });

  window.addEventListener('blur', () => { world.keys = {}; });
}

/** Expose dock actions to render.js buttons. */
export { dock, launch, startScan, tryLand, openDock };
export { bodyById, bodyInRange };
