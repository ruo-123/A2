// Vela Drift — tuning numbers, palette, field size and body definitions.
// Nothing here draws or decides anything; it is the single place to tune the game.

// Logical playfield. The canvas is always 1280x720 and CSS scales it to the window.
export const FIELD_W = 1280;
export const FIELD_H = 720;

// HUD bar across the top; the star map lives below it, left of the log panel.
export const HUD_H = 64;
export const LOG_W = 300;
export const MAP_X = 16;
export const MAP_Y = HUD_H + 12;
export const MAP_W = FIELD_W - LOG_W - 32; // 948
export const MAP_H = FIELD_H - MAP_Y - 16; // 628

// Ship flight tuning.
export const THRUST = 300; // px/s^2 while a thrust key is held
export const DRAG = 0.55; // velocity damping per second
export const MAX_SPEED = 360;
export const FUEL_BURN = 5.5; // fuel per second of thrust
export const FUEL_MAX = 120;
export const HULL_MAX = 100;
export const SCAN_RANGE = 96; // px beyond a body's radius where scan/land/dock work
export const SCAN_TIME = 2.0; // seconds a scan takes

// Economy: refuel / repair / sell prices at Beaconhome.
export const REFUEL_AMOUNT = 50;
export const REFUEL_COST = 10;
export const REPAIR_AMOUNT = 40;
export const REPAIR_COST = 8;
export const PRICE = { ore: 8, crystal: 12, data: 10 };

// One coherent art voice: deep space blues against warm amber starlight,
// each world with its own unmistakable palette.
export const PALETTE = {
  spaceTop: '#050914',
  spaceMid: '#0a1230',
  spaceLow: '#101a3a',
  star: '#ffd27a',
  starCore: '#fff3c4',
  amber: '#ffb347',
  amberBright: '#ffd27a',
  cyan: '#7fe3ff',
  text: '#f4ead6',
  muted: '#b9c4d6',
  dim: '#7d8aa5',
  panel: '#0d1526ee',
  panelEdge: '#3a5a8a',
  panelEdgeHot: '#ffb347',
  good: '#7dff9e',
  warn: '#ffb347',
  bad: '#ff6b6b',
  fuel: '#ffb347',
  hull: '#7fe3ff',
  ore: '#e08a4e',
  crystal: '#9fe8ff',
  data: '#c9a7ff',
  credit: '#ffd27a',
};

/**
 * The bodies of the Halcyon Reach. Every world is original: its own name,
 * look and discovery. `yield` is what a landing harvests (3 nodes each);
 * the Whisper anomaly cannot be landed on — it is scan-only.
 */
export const BODIES = [
  {
    id: 'beaconhome', kind: 'station', name: 'Beaconhome', x: 150, y: 380, r: 30,
    tag: 'Home station', blurb: 'Your home port. Dock to refuel, repair and sell cargo.',
    color: '#9fb4d8', dark: '#5a6c8f', glow: '#7fe3ff',
  },
  {
    id: 'cinder', kind: 'planet', name: 'Cinder', x: 330, y: 195, r: 30,
    tag: 'Volcanic world', blurb: 'Magma vents crack its black crust — rich in ember ore.',
    color: '#e05a2e', dark: '#5e2410', glow: '#ff8a3d',
    yield: 'ore', yieldLabel: 'Ember ore', surface: 'volcanic',
    discovery: 'Magma vents rich in ember ore. The crust sings when it cools.',
  },
  {
    id: 'thalassa', kind: 'planet', name: 'Thalassa', x: 470, y: 535, r: 38,
    tag: 'Ocean world', blurb: 'One endless sea under a pale sky. Something glows below.',
    color: '#2e7fc2', dark: '#0f3a5e', glow: '#5ab8ff',
    yield: 'data', yieldLabel: 'Tide data', surface: 'ocean',
    discovery: 'Bioluminescent tides — the first sign of native life in the Reach.',
  },
  {
    id: 'frostmere', kind: 'planet', name: 'Frostmere', x: 685, y: 175, r: 32,
    tag: 'Ice world', blurb: 'Glaciers of blue ice hide frost crystals in their cracks.',
    color: '#bfe8ff', dark: '#4a7a9e', glow: '#cfeeff',
    yield: 'crystal', yieldLabel: 'Frost crystal', surface: 'ice',
    discovery: 'Frost crystals grow in the glacier cracks, humming faintly.',
  },
  {
    id: 'verdania', kind: 'planet', name: 'Verdania', x: 855, y: 400, r: 36,
    tag: 'Jungle world', blurb: 'A green world breathing under triple cloud bands.',
    color: '#4fae5a', dark: '#1d4a26', glow: '#8fe89a',
    yield: 'data', yieldLabel: 'Spore data', surface: 'jungle',
    discovery: 'Spore clouds drift over the canopy — a living weather system.',
  },
  {
    id: 'whisper', kind: 'anomaly', name: 'The Whisper', x: 715, y: 505, r: 20,
    tag: 'Derelict signal', blurb: 'A silent derelict, broadcasting one repeating note.',
    color: '#c9a7ff', dark: '#4a3570', glow: '#d9bfff',
    yield: null, yieldLabel: null, surface: null,
    discovery: 'A derelict probe from a forgotten expedition — its archive is intact.',
  },
];

// The star at the system's heart. Flying into it hurts.
export const STAR = { x: 490, y: 350, r: 44 };

// Resource definitions: id, HUD label, colour.
export const RESOURCES = {
  ore: { id: 'ore', label: 'Ore', color: PALETTE.ore },
  crystal: { id: 'crystal', label: 'Crystal', color: PALETTE.crystal },
  data: { id: 'data', label: 'Data', color: PALETTE.data },
};

/** Deterministic PRNG (mulberry32) so ?seed=N stages identical stars and asteroids. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
