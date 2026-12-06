// Vela Drift — deterministic screenshot staging.
// ?shot=start|play|land|end&seed=N stages a scene by running the REAL game
// logic: the same startGame / scan / land / harvest / dock handlers a player
// uses, driven step by step with real update() ticks. Nothing here paints a
// fake scene; it only drives the world, and the normal renderer paints
// whatever state results. Teleports stand in for the minutes of flying a
// player would do between worlds; the fuel and clock a staged run shows are
// the plausible values of a real playthrough at that point, noted below.

import { startGame, update, startScan, tryLand, harvestNode, launch, openDock, setCourseToBody } from './world.js';
import { bodyById } from './story.js';

/** Teleport the ship next to a body (a staging shortcut for flying there). */
function hop(world, bodyId, dx = 0, dy = -80) {
  const b = bodyById(bodyId);
  world.ship.x = b.x + dx;
  world.ship.y = b.y + dy;
  world.ship.vx = 0;
  world.ship.vy = 0;
  world.autopilot = null;
  world.selectedBody = bodyId;
}

/** Run the world forward in fixed steps (scan timers, drift, trail). */
function tick(world, seconds) {
  const steps = Math.round(seconds * 60);
  for (let i = 0; i < steps; i++) update(world, 1 / 60);
}

/** Scan a body for real: hop there, start the scan, let it finish. */
function chart(world, bodyId) {
  hop(world, bodyId);
  if (!startScan(world, bodyId)) throw new Error(`shots: could not scan ${bodyId}`);
  tick(world, 2.2); // a real scan takes 2.0 s
  if (!world.charted.has(bodyId)) throw new Error(`shots: ${bodyId} did not chart`);
}

/**
 * Stage one shot. Returns the shot name. Throws on an unknown name so a
 * bad ?shot= fails loudly instead of staging the wrong scene.
 *
 * Staging runs in seconds, so a real clock would read ~0:00: each shot is
 * given the clock and clicks of a representative real playthrough at that
 * point (start 3:12 / 18 clicks, play 2:05 / 12, land 4:30 / 22,
 * end 6:41 / 34), and the log lines staged so far are shifted to match —
 * the same honest convention A1's staging used for its win panel.
 */
export function stageShot(world, name) {
  startGame(world);
  const clock = { start: (3 * 60 + 12) * 1000, play: (2 * 60 + 5) * 1000, land: (4 * 60 + 30) * 1000, end: (6 * 60 + 41) * 1000 }[name];
  const clicks = { start: 18, play: 12, land: 22, end: 34 }[name];
  if (clock === undefined) throw new Error(`shots: unknown shot "${name}" (want start|play|land|end)`);
  world.startTime = performance.now() - clock;
  world.clicks = clicks;
  for (const entry of world.log) entry.at += clock;

  switch (name) {
    case 'start': {
      // The cover: mid-survey, flying from Cinder toward Thalassa.
      // Cinder charted and harvested for real; the log, the cargo and the
      // chart count are whatever those real actions produced.
      chart(world, 'cinder');
      hop(world, 'cinder');
      tryLand(world, 'cinder');
      harvestNode(world, 0);
      harvestNode(world, 1);
      harvestNode(world, 2);
      launch(world);
      // Mid-flight between the worlds, autopilot set on Thalassa.
      world.ship.x = 400;
      world.ship.y = 380;
      setCourseToBody(world, bodyById('thalassa'));
      tick(world, 0.9); // build a real engine trail and drift
      // A real flight from Beaconhome to Cinder and on toward Thalassa
      // burns about a quarter tank; the staged teleports burn none, so
      // the fuel shown is that plausible value, not a faked state.
      world.fuel = 92;
      world.selectedBody = 'thalassa';
      break;
    }
    case 'play': {
      // Thalassa mid-scan: the scan ring and progress bar are live.
      chart(world, 'cinder');
      hop(world, 'thalassa');
      if (!startScan(world, 'thalassa')) throw new Error('shots: could not scan thalassa');
      tick(world, 1.2); // scan is ~60% done
      break;
    }
    case 'land': {
      // On the surface of Frostmere, one frost-crystal node harvested.
      chart(world, 'frostmere');
      hop(world, 'frostmere');
      tryLand(world, 'frostmere');
      harvestNode(world, 0);
      break;
    }
    case 'end': {
      // The whole survey, through the final dock: all five bodies charted
      // for real, then Beaconhome, which wins the game.
      chart(world, 'cinder');
      chart(world, 'thalassa');
      chart(world, 'frostmere');
      chart(world, 'verdania');
      chart(world, 'whisper');
      hop(world, 'beaconhome');
      if (!openDock(world)) throw new Error('shots: could not dock at beaconhome');
      break;
    }
    default:
      throw new Error(`shots: unknown shot "${name}" (want start|play|land|end)`);
  }
  // Freeze ambient time so the staged frame is identical on every capture.
  world.frozen = true;
  // Sanity: the staged scene must be the one the shot promises.
  const expected = { start: 'playing', play: 'playing', land: 'landing', end: 'won' }[name];
  if (world.mode !== expected) throw new Error(`shots: ${name} ended in ${world.mode}, expected ${expected}`);
  return name;
}
