// Vela Drift — world state machine: flight physics, scanning, landing,
// docking, cargo, fuel and hull, the log, and the win / lose conditions.
// No drawing, no DOM. Rendering reads this state; input writes through it.

import {
  FIELD_W, FIELD_H, MAP_X, MAP_Y, MAP_W, MAP_H,
  THRUST, DRAG, MAX_SPEED, FUEL_BURN, FUEL_MAX, HULL_MAX,
  SCAN_RANGE, SCAN_TIME, STAR, BODIES,
} from './config.js';
import { bodyById, chartTargets, scanResult, nodeYield, dockAction, objective } from './story.js';
import { mulberry32 } from './config.js';

export const TITLE = 'title'; // title screen
export const PLAYING = 'playing'; // star map
export const LANDING = 'landing'; // planet surface view
export const WON = 'won';
export const LOST = 'lost';

/** Fresh world state. `seed` drives the deterministic stars and asteroids. */
export function createWorld(seed = 20261206) {
  const rng = mulberry32(seed);
  const stars = Array.from({ length: 170 }, () => ({
    x: rng() * FIELD_W, y: rng() * FIELD_H,
    r: 0.5 + rng() * 1.6, tw: rng() * Math.PI * 2, sp: 0.4 + rng() * 1.6,
  }));
  const nebulae = Array.from({ length: 6 }, () => ({
    x: 60 + rng() * (FIELD_W - 120), y: 90 + rng() * (FIELD_H - 180),
    r: 130 + rng() * 180, hue: rng(),
  }));
  const asteroids = Array.from({ length: 7 }, (_, i) => ({
    x: MAP_X + 60 + rng() * (MAP_W - 120), y: MAP_Y + 50 + rng() * (MAP_H - 100),
    vx: (rng() - 0.5) * 20, vy: (rng() - 0.5) * 20,
    r: 9 + rng() * 8, rot: rng() * Math.PI * 2, vr: (rng() - 0.5) * 0.8, i,
  }));
  return {
    mode: TITLE,
    seed, rng,
    stars, nebulae, asteroids,
    ship: { x: 205, y: 380, vx: 0, vy: 0, angle: 0, thrusting: false },
    autopilot: null, // { x, y } the ship is steering itself toward, or null
    fuel: FUEL_MAX,
    hull: HULL_MAX,
    credits: 30,
    cargo: { ore: 0, crystal: 0, data: 0 },
    charted: new Set(),
    log: [], // { at, text } newest first, capped
    toast: null, // { text, until } short feedback line
    scan: null, // { bodyId, progress } while a scan runs
    dockOpen: false,
    landing: null, // { bodyId, nodes: [{x,y,taken,kind}] } in the surface view
    keys: {}, // held keys, set by input.js
    hoverBody: null,
    selectedBody: null, // body id the context panel shows
    invuln: 0, // seconds of post-hit immunity
    shake: 0, // screen shake left, seconds
    particles: [], // engine trail {x,y,vx,vy,life}
    clicks: 0,
    startTime: 0,
    elapsedMs: 0,
    winTimeMs: null,
    loseReason: null,
    bestMs: loadBest(),
    time: 0, // seconds since boot, drives ambient animation
    frozen: false, // screenshot staging freezes ambient time
    sound: null, // one pending sound name, main.js plays it once
    outOfFuel: false, // fuel empty but within dock range of Beaconhome
  };
}

/** Best time in localStorage; fail-safe (private mode, blocked storage). */
export function loadBest() {
  try {
    const v = window.localStorage.getItem('vela-drift-best-ms');
    const n = v === null ? null : Number(v);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch { return null; }
}
function saveBest(ms) {
  try { window.localStorage.setItem('vela-drift-best-ms', String(ms)); } catch { /* storage unavailable: best time just isn't kept */ }
}

/** Start (or restart) a run: title -> map, everything reset. */
export function startGame(world) {
  const best = world.bestMs;
  const seed = world.seed;
  Object.assign(world, createWorld(seed));
  world.bestMs = best;
  world.mode = PLAYING;
  world.startTime = performance.now();
  log(world, 'Survey begun. Chart every world of the Halcyon Reach.');
  log(world, 'Beaconhome is home — dock there to refuel and sell cargo.');
}

/** Append a log line, newest first, capped at 40 kept (8 shown). */
export function log(world, text) {
  const at = world.startTime ? Math.max(0, performance.now() - world.startTime) : 0;
  world.log.unshift({ at, text });
  if (world.log.length > 40) world.log.length = 40;
}

/** Short feedback toast, shown for ~2.5 s. */
function toast(world, text) {
  world.toast = { text, until: world.time + 2.5 };
}

/** Distance from the ship to a body's centre. */
export function distToBody(world, body) {
  return Math.hypot(world.ship.x - body.x, world.ship.y - body.y);
}

/** True when the ship is close enough to interact with the body. */
export function bodyInRange(world, body) {
  return distToBody(world, body) <= body.r + SCAN_RANGE;
}

/** Nearest body in interaction range, or null. */
export function nearestBodyInRange(world) {
  let best = null, bestD = Infinity;
  for (const b of BODIES) {
    const d = distToBody(world, b);
    if (d <= b.r + SCAN_RANGE && d < bestD) { bestD = d; best = b; }
  }
  return best;
}

/**
 * Nearest body in range that can still be scanned (not the station, not
 * already charted). Ranges overlap near the Whisper and Verdania, so E must
 * prefer a scannable world over a nearer charted one.
 */
export function nearestScannable(world) {
  let best = null, bestD = Infinity;
  for (const b of BODIES) {
    if (b.kind === 'station' || world.charted.has(b.id)) continue;
    const d = distToBody(world, b);
    if (d <= b.r + SCAN_RANGE && d < bestD) { bestD = d; best = b; }
  }
  return best;
}

/** Body whose disc the point is on (for clicks), or null. */
export function bodyAt(world, x, y) {
  let best = null, bestD = Infinity;
  for (const b of BODIES) {
    const d = Math.hypot(x - b.x, y - b.y);
    if (d <= b.r + 14 && d < bestD) { bestD = d; best = b; }
  }
  return best;
}

/** "mm:ss" for the log clock and the ending panel. */
export function formatTime(ms) {
  if (ms === null || ms === undefined) return '—';
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function chartedCount(world) { return world.charted.size; }
export function chartTotal() { return chartTargets().length; }
export function objectiveText(world) { return objective(world); }

/** Steer toward a point (click on empty space or on a body). */
export function setCourse(world, x, y) {
  if (world.mode !== PLAYING) return;
  world.autopilot = {
    x: Math.max(MAP_X + 10, Math.min(MAP_X + MAP_W - 10, x)),
    y: Math.max(MAP_Y + 10, Math.min(MAP_Y + MAP_H - 10, y)),
  };
  world.scan = null;
  world.dockOpen = false;
}

/** Steer toward a body, stopping just outside it, in scan / land / dock range. */
export function setCourseToBody(world, body) {
  if (world.mode !== PLAYING) return;
  const dx = world.ship.x - body.x, dy = world.ship.y - body.y;
  const d = Math.hypot(dx, dy) || 1;
  const stop = body.r + 70;
  setCourse(world, body.x + (dx / d) * stop, body.y + (dy / d) * stop);
}

/** Begin a scan of the nearest in-range body (E or the Scan button). */
export function startScan(world, bodyId = null) {
  if (world.mode !== PLAYING || world.scan) return false;
  const body = bodyId ? bodyById(bodyId) : nearestScannable(world);
  if (!body || body.kind === 'station') return false;
  if (world.charted.has(body.id)) { toast(world, `${body.name} is already charted.`); return false; }
  if (!bodyInRange(world, body)) { toast(world, `Too far from ${body.name} — fly closer.`); return false; }
  world.scan = { bodyId: body.id, progress: 0 };
  world.sound = 'scanStart';
  toast(world, `Scanning ${body.name}…`);
  return true;
}

/** Finish a scan: chart the body, log the discovery, pay the data. */
function completeScan(world) {
  const body = bodyById(world.scan.bodyId);
  world.scan = null;
  if (!body) return;
  world.charted.add(body.id);
  const result = scanResult(body);
  log(world, result.log);
  world.cargo.data += result.data;
  world.sound = result.sound;
  toast(world, `${body.name} charted! +${result.data} data.`);
  if (world.charted.size === chartTotal()) {
    log(world, 'All worlds charted! Return to Beaconhome and dock to deliver the survey.');
  }
}

/** Land on the nearest in-range planet (L or the Land button). */
export function tryLand(world, bodyId = null) {
  if (world.mode !== PLAYING) return false;
  const body = bodyId ? bodyById(bodyId) : nearestBodyInRange(world);
  if (!body || body.kind !== 'planet') {
    if (body && body.kind === 'anomaly') toast(world, 'The Whisper is too unstable to land on — scan it instead.');
    else if (body && body.kind === 'station') toast(world, 'That is Beaconhome — dock with E, not land.');
    return false;
  }
  if (!bodyInRange(world, body)) { toast(world, `Too far from ${body.name} — fly closer.`); return false; }
  const rng = mulberry32(world.seed + body.x);
  world.landing = {
    bodyId: body.id,
    nodes: [300, 640, 980].map((x) => ({
      x: x + (rng() - 0.5) * 60, y: 520 + rng() * 60, taken: false, kind: body.yield,
    })),
  };
  world.mode = LANDING;
  world.autopilot = null;
  world.scan = null;
  world.ship.vx = 0; world.ship.vy = 0;
  world.sound = 'land';
  log(world, `Landed on ${body.name}. Harvest the ${body.yieldLabel.toLowerCase()} nodes.`);
  return true;
}

/** Harvest one surface node by click. */
export function harvestNode(world, index) {
  if (world.mode !== LANDING || !world.landing) return false;
  const node = world.landing.nodes[index];
  if (!node || node.taken) return false;
  node.taken = true;
  const body = bodyById(world.landing.bodyId);
  const gain = nodeYield(body);
  for (const [k, v] of Object.entries(gain)) world.cargo[k] += v;
  world.sound = 'pickup';
  const gained = Object.entries(gain).map(([k, v]) => `+${v} ${k}`).join(', ');
  log(world, `Harvested ${gained} on ${body.name}.`);
  toast(world, `Harvested ${gained}.`);
  if (world.landing.nodes.every((n) => n.taken)) {
    log(world, `${body.name} fully harvested — launch when ready.`);
  }
  return true;
}

/** Launch from the surface back to the map. */
export function launch(world) {
  if (world.mode !== LANDING || !world.landing) return false;
  const body = bodyById(world.landing.bodyId);
  world.mode = PLAYING;
  world.landing = null;
  world.ship.x = body.x;
  world.ship.y = body.y - body.r - 46;
  world.ship.vx = 0; world.ship.vy = 0;
  world.sound = 'launch';
  return true;
}

/** Open the dock panel at Beaconhome (E or the Dock button). */
export function openDock(world) {
  if (world.mode !== PLAYING) return false;
  const station = bodyById('beaconhome');
  if (!bodyInRange(world, station)) { toast(world, 'Too far from Beaconhome — fly closer to dock.'); return false; }
  world.dockOpen = true;
  world.autopilot = null;
  world.scan = null;
  world.outOfFuel = false;
  world.sound = 'dock';
  if (world.charted.size === chartTotal()) winGame(world);
  return true;
}

/** Run one dock action (buttons 1/2/3 in the panel). */
export function dock(world, action) {
  if (!world.dockOpen || world.mode !== PLAYING) return false;
  const result = dockAction(world, action);
  log(world, result.log);
  if (result.ok) {
    if (result.apply) {
      if (result.apply.fuel) world.fuel = Math.min(FUEL_MAX, world.fuel + result.apply.fuel);
      if (result.apply.hull) world.hull = Math.min(HULL_MAX, world.hull + result.apply.hull);
      if (result.apply.credits) world.credits = Math.max(0, world.credits + result.apply.credits);
      if (result.apply.clearCargo) world.cargo = { ore: 0, crystal: 0, data: 0 };
    }
    world.sound = result.sound || 'dock';
  } else {
    world.sound = 'deny';
  }
  return result.ok;
}

/** Win: stop the clock, record the best time, switch to the ending panel. */
function winGame(world) {
  world.mode = WON;
  world.dockOpen = false;
  world.winTimeMs = performance.now() - world.startTime;
  world.elapsedMs = world.winTimeMs;
  if (world.bestMs === null || world.winTimeMs < world.bestMs) {
    world.bestMs = world.winTimeMs;
    saveBest(world.winTimeMs);
  }
  log(world, 'Survey delivered at Beaconhome. The Halcyon Reach is charted!');
  world.sound = 'win';
}

/** Lose: fuel out (adrift) or hull zero (destroyed). */
function loseGame(world, reason) {
  world.mode = LOST;
  world.loseReason = reason;
  world.elapsedMs = performance.now() - world.startTime;
  world.sound = 'lose';
  log(world, reason === 'fuel'
    ? 'Fuel exhausted — the Wren drifts silent in the dark.'
    : 'Hull breached — the Wren is lost. The survey ends here.');
}

/** Per-frame update: flight, scanning, hazards, timers. */
export function update(world, dt) {
  if (world.frozen) return; // screenshot staging: a still frame
  world.time += dt;
  if (world.toast && world.time >= world.toast.until) world.toast = null;
  if (world.invuln > 0) world.invuln -= dt;
  if (world.shake > 0) world.shake -= dt;

  // Ambient drift: the derelict circles slowly; asteroids tumble on.
  const whisper = bodyById('whisper');
  whisper.x = 715 + Math.cos(world.time * 0.08) * 14;
  whisper.y = 505 + Math.sin(world.time * 0.08) * 10;
  for (const a of world.asteroids) {
    a.x += a.vx * dt;
    a.y += a.vy * dt;
    a.rot += a.vr * dt;
    if (a.x < MAP_X - 20) a.x = MAP_X + MAP_W + 20;
    if (a.x > MAP_X + MAP_W + 20) a.x = MAP_X - 20;
    if (a.y < MAP_Y - 20) a.y = MAP_Y + MAP_H + 20;
    if (a.y > MAP_Y + MAP_H + 20) a.y = MAP_Y - 20;
  }

  if (world.mode !== PLAYING) {
    // Trail particles fade even on the landing screen.
    world.particles = world.particles.filter((p) => (p.life -= dt) > 0);
    return;
  }

  // Scan progress.
  if (world.scan) {
    world.scan.progress += dt / SCAN_TIME;
    if (world.scan.progress >= 1) completeScan(world);
  }

  const s = world.ship;
  let ax = 0, ay = 0;
  const k = world.keys;
  if (k['arrowup'] || k['w']) ay -= 1;
  if (k['arrowdown'] || k['s']) ay += 1;
  if (k['arrowleft'] || k['a']) ax -= 1;
  if (k['arrowright'] || k['d']) ax += 1;

  // Autopilot: steer toward the course target, brake on arrival.
  if (world.autopilot && ax === 0 && ay === 0) {
    const dx = world.autopilot.x - s.x;
    const dy = world.autopilot.y - s.y;
    const d = Math.hypot(dx, dy);
    if (d < 14) {
      world.autopilot = null;
    } else {
      const speed = Math.hypot(s.vx, s.vy);
      const want = Math.min(MAX_SPEED, d * 1.6);
      ax = dx / d; ay = dy / d;
      if (speed > want) { ax = 0; ay = 0; } // coast down, no burn
    }
  }

  const thrusting = (ax !== 0 || ay !== 0) && world.fuel > 0;
  s.thrusting = thrusting;
  if (thrusting) {
    const len = Math.hypot(ax, ay);
    s.vx += (ax / len) * THRUST * dt;
    s.vy += (ay / len) * THRUST * dt;
    world.fuel = Math.max(0, world.fuel - FUEL_BURN * dt);
    // Engine trail.
    if (world.particles.length < 90) {
      world.particles.push({
        x: s.x - Math.cos(s.angle) * 14, y: s.y - Math.sin(s.angle) * 14,
        vx: -s.vx * 0.1 + (Math.random() - 0.5) * 20, vy: -s.vy * 0.1 + (Math.random() - 0.5) * 20,
        life: 0.5,
      });
    }
  }

  // Drag + speed cap.
  const damp = Math.exp(-DRAG * dt);
  s.vx *= damp; s.vy *= damp;
  const speed = Math.hypot(s.vx, s.vy);
  if (speed > MAX_SPEED) { s.vx *= MAX_SPEED / speed; s.vy *= MAX_SPEED / speed; }
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  if (speed > 12) s.angle = Math.atan2(s.vy, s.vx);

  // Soft bounce off the map edges.
  if (s.x < MAP_X + 12) { s.x = MAP_X + 12; s.vx = Math.abs(s.vx) * 0.5; }
  if (s.x > MAP_X + MAP_W - 12) { s.x = MAP_X + MAP_W - 12; s.vx = -Math.abs(s.vx) * 0.5; }
  if (s.y < MAP_Y + 12) { s.y = MAP_Y + 12; s.vy = Math.abs(s.vy) * 0.5; }
  if (s.y > MAP_Y + MAP_H - 12) { s.y = MAP_Y + MAP_H - 12; s.vy = -Math.abs(s.vy) * 0.5; }

  // Trail particles fade.
  for (const p of world.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
  world.particles = world.particles.filter((p) => p.life > 0);

  // The star burns: flying into it hurts and throws the ship clear.
  const ds = Math.hypot(s.x - STAR.x, s.y - STAR.y);
  if (ds < STAR.r + 14 && world.invuln <= 0) hitHazard(world, 15, STAR.x, STAR.y, 'The star’s corona scorches the hull!');

  // Asteroid collisions.
  if (world.invuln <= 0) {
    for (const a of world.asteroids) {
      const d = Math.hypot(s.x - a.x, s.y - a.y);
      if (d < a.r + 13) {
        hitHazard(world, 10, a.x, a.y, 'Asteroid strike! Hull damaged.');
        break;
      }
    }
  }

  // Fuel empty: mercy at the station, otherwise adrift.
  if (world.fuel <= 0 && !world.outOfFuel) {
    const station = bodyById('beaconhome');
    if (bodyInRange(world, station)) {
      world.outOfFuel = true;
      log(world, 'Fuel empty — dock at Beaconhome now!');
      toast(world, 'Fuel empty! Dock at Beaconhome (E).');
      world.sound = 'alarm';
    } else {
      loseGame(world, 'fuel');
    }
  }

  if (world.hull <= 0) loseGame(world, 'hull');
}

/** One hazard hit: damage, bounce away, alarm, brief immunity. */
function hitHazard(world, dmg, hx, hy, text) {
  const s = world.ship;
  world.hull = Math.max(0, world.hull - dmg);
  const dx = s.x - hx, dy = s.y - hy;
  const d = Math.hypot(dx, dy) || 1;
  s.vx = (dx / d) * 220;
  s.vy = (dy / d) * 220;
  world.invuln = 1.5;
  world.shake = 0.4;
  // The autopilot is NOT cancelled: the ship steadies itself and resumes
  // its course, so one rock cannot strand a player mid-flight.
  log(world, text);
  toast(world, text);
  world.sound = 'alarm';
}
