// Vela Drift — the survey rules: what scanning, landing, docking and
// harvesting do, and the words the ship's log records for each discovery.
// Pure decisions, no drawing: world.js calls these, render.js shows them.

import { BODIES, PRICE, REFUEL_AMOUNT, REFUEL_COST, REPAIR_AMOUNT, REPAIR_COST } from './config.js';

/** Body lookup by id. */
export function bodyById(id) {
  return BODIES.find((b) => b.id === id) || null;
}

/** How many bodies must be charted to finish the survey (all but the station). */
export function chartTargets() {
  return BODIES.filter((b) => b.kind !== 'station');
}

/** The objective line the HUD shows, driven by real state. */
export function objective(world) {
  const n = world.charted.size;
  const total = chartTargets().length;
  if (world.mode === 'won') return 'Survey complete — the Reach is charted.';
  if (world.mode === 'lost') return 'Survey failed.';
  if (n < total) return `Chart ${total - n} more ${total - n === 1 ? 'body' : 'bodies'} — scan or land on a world.`;
  return 'Survey complete! Return to Beaconhome and dock.';
}

/**
 * Scan result for a body: the log line and what it pays.
 * Scanning is the only way to chart a body.
 */
export function scanResult(body) {
  if (body.kind === 'station') return null;
  const data = body.id === 'whisper' ? 2 : 1;
  return {
    log: `Charted ${body.name} — ${body.discovery}`,
    data,
    sound: 'scanDone',
  };
}

/** Landing harvest: what one node pays on this world (2 units of its yield). */
export function nodeYield(body) {
  return body.yield ? { [body.yield]: 2 } : {};
}

/** Dock actions at Beaconhome. Each returns { ok, log, sound } or { ok: false, log }. */
export function dockAction(world, action) {
  if (action === 'refuel') {
    if (world.fuel >= 120) return { ok: false, log: 'Tanks already full — no fuel bought.' };
    if (world.credits < REFUEL_COST) return { ok: false, log: `Refuel needs ${REFUEL_COST} cr — sell some cargo first.` };
    const amount = Math.min(REFUEL_AMOUNT, 120 - world.fuel);
    return { ok: true, log: `Refuelled +${Math.round(amount)} fuel for ${REFUEL_COST} cr.`, sound: 'dock', apply: { fuel: amount, credits: -REFUEL_COST } };
  }
  if (action === 'repair') {
    if (world.hull >= 100) return { ok: false, log: 'Hull already at 100% — no repairs needed.' };
    if (world.credits < REPAIR_COST) return { ok: false, log: `Repairs need ${REPAIR_COST} cr — sell some cargo first.` };
    const amount = Math.min(REPAIR_AMOUNT, 100 - world.hull);
    return { ok: true, log: `Hull patched +${Math.round(amount)}% for ${REPAIR_COST} cr.`, sound: 'dock', apply: { hull: amount, credits: -REPAIR_COST } };
  }
  if (action === 'sell') {
    const ore = world.cargo.ore, crystal = world.cargo.crystal, data = world.cargo.data;
    const total = ore + crystal + data;
    if (total === 0) return { ok: false, log: 'Cargo hold is empty — nothing to sell.' };
    const value = ore * PRICE.ore + crystal * PRICE.crystal + data * PRICE.data;
    return {
      ok: true,
      log: `Sold ${total} cargo for ${value} cr (${ore} ore, ${crystal} crystal, ${data} data).`,
      sound: 'sell',
      apply: { credits: value, clearCargo: true },
    };
  }
  return { ok: false, log: 'Unknown dock action.' };
}

/** Title-screen briefing text. */
export const BRIEFING = [
  'You are Mara Venn, survey pilot of the skiff SS Wren.',
  'Chart every world of the Halcyon Reach, then bring the survey home.',
  'Fly with WASD or arrows. Click a world to set a course, or steer by hand.',
  'Near a world, press E to scan it, L to land and harvest it.',
  'Dock at Beaconhome to refuel, repair and sell cargo.',
  'Watch your fuel and hull — run out of either and the survey ends.',
];
