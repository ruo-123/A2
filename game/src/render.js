// Vela Drift — all painting: starfield, worlds, ship, HUD, log panel,
// context and dock panels, the landing view, title and ending screens.
// Reads world state only; registers this frame's buttons via input.js.

import {
  FIELD_W, FIELD_H, HUD_H, LOG_W, MAP_X, MAP_Y, MAP_W, MAP_H,
  STAR, BODIES, PALETTE, SCAN_RANGE,
} from './config.js';
import { TITLE, PLAYING, LANDING, WON, LOST, formatTime, chartedCount, chartTotal, objectiveText, distToBody, bodyInRange, nearestBodyInRange, nearestScannable, startGame } from './world.js';
import { bodyById, chartTargets } from './story.js';
import { buttons, addButton } from './input.js';
import { dock, launch, startScan, tryLand, openDock } from './world.js';
import { isMuted } from './audio.js';

const LOG_X = FIELD_W - LOG_W - 16;
const LOG_Y = MAP_Y;

/** Wrap text to a max width; returns lines. */
function wrap(ctx, text, maxW) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

/** Rounded rectangle path. */
function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Panel: dark fill, thin edge, optional hot edge. */
function panel(ctx, x, y, w, h, hot = false) {
  rrect(ctx, x, y, w, h, 8);
  ctx.fillStyle = PALETTE.panel;
  ctx.fill();
  ctx.strokeStyle = hot ? PALETTE.panelEdgeHot : PALETTE.panelEdge;
  ctx.lineWidth = hot ? 2 : 1;
  ctx.stroke();
}

/** A labelled button; registers itself for input. */
function button(ctx, id, x, y, w, h, label, enabled = true, action = null) {
  rrect(ctx, x, y, w, h, 6);
  ctx.fillStyle = enabled ? '#1d3350' : '#1a2233';
  ctx.fill();
  ctx.strokeStyle = enabled ? PALETTE.amber : '#3a4a6b';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = enabled ? PALETTE.text : PALETTE.dim;
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  if (enabled && action) addButton(id, x, y, w, h, action);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

/** Small resource chip: coloured dot + "Ore 4". */
function chip(ctx, x, y, color, label, value) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x + 6, y, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${label} ${value}`, x + 16, y + 1);
  ctx.textBaseline = 'alphabetic';
  return x + 16 + ctx.measureText(`${label} ${value}`).width + 18;
}

/** A labelled bar (fuel / hull). Shows the raw value, e.g. FUEL 92. */
function bar(ctx, x, y, w, label, frac, color, value) {
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y + 4);
  const bx = x + 42;
  const bw = w - 42;
  rrect(ctx, bx, y - 6, bw, 12, 6);
  ctx.fillStyle = '#0a1226';
  ctx.fill();
  rrect(ctx, bx, y - 6, Math.max(0, bw * Math.min(1, Math.max(0, frac))), 12, 6);
  ctx.fillStyle = frac < 0.25 ? PALETTE.bad : color;
  ctx.fill();
  ctx.strokeStyle = '#3a4a6b';
  ctx.lineWidth = 1;
  rrect(ctx, bx, y - 6, bw, 12, 6);
  ctx.stroke();
  ctx.fillStyle = PALETTE.text;
  ctx.font = '12px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`${value}`, bx + bw + 34, y + 4);
  ctx.textAlign = 'left';
}

/** Paint the whole frame for the current mode. */
export function render(ctx, world) {
  buttons.length = 0; // this frame's buttons, rebuilt below
  ctx.save();
  if (world.shake > 0) {
    const s = world.shake * 14;
    ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  }
  drawSpace(ctx, world);
  if (world.mode === TITLE) drawTitle(ctx, world);
  else if (world.mode === LANDING) drawLanding(ctx, world);
  else {
    drawMap(ctx, world);
    drawHud(ctx, world);
    drawLog(ctx, world);
    if (world.mode === PLAYING) drawContext(ctx, world);
    if (world.dockOpen && world.mode === PLAYING) drawDock(ctx, world);
    if (world.mode === WON) drawEnd(ctx, world, true);
    if (world.mode === LOST) drawEnd(ctx, world, false);
  }
  ctx.restore();
}

/** Deep-space backdrop: gradient, nebulae, twinkling stars. */
function drawSpace(ctx, world) {
  const g = ctx.createLinearGradient(0, 0, 0, FIELD_H);
  g.addColorStop(0, PALETTE.spaceTop);
  g.addColorStop(0.55, PALETTE.spaceMid);
  g.addColorStop(1, PALETTE.spaceLow);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, FIELD_W, FIELD_H);
  for (const n of world.nebulae) {
    const hue = ['#1d3a6b', '#3a1d5e', '#123f4a', '#5e2a3a'][Math.floor(n.hue * 4) % 4];
    const rg = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.r);
    rg.addColorStop(0, hue + '55');
    rg.addColorStop(1, hue + '00');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const s of world.stars) {
    const a = 0.45 + 0.45 * Math.sin(world.time * s.sp + s.tw);
    ctx.globalAlpha = Math.max(0.15, a);
    ctx.fillStyle = '#dfe9ff';
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** The star Halcyon: bright core, warm glow, slow flare. */
function drawStar(ctx, world) {
  const pulse = 1 + 0.06 * Math.sin(world.time * 0.8);
  const rg = ctx.createRadialGradient(STAR.x, STAR.y, 0, STAR.x, STAR.y, STAR.r * 3.2 * pulse);
  rg.addColorStop(0, '#fff3c488');
  rg.addColorStop(0.4, '#ffb34744');
  rg.addColorStop(1, '#ffb34700');
  ctx.fillStyle = rg;
  ctx.beginPath();
  ctx.arc(STAR.x, STAR.y, STAR.r * 3.2 * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.starCore;
  ctx.beginPath();
  ctx.arc(STAR.x, STAR.y, STAR.r * 0.62, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.star;
  ctx.beginPath();
  ctx.arc(STAR.x, STAR.y, STAR.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath();
  ctx.arc(STAR.x - STAR.r * 0.3, STAR.y - STAR.r * 0.3, STAR.r * 0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('HALCYON', STAR.x, STAR.y + STAR.r + 18);
  ctx.textAlign = 'left';
}

/** One world: its own palette, surface marks and name. */
function drawBody(ctx, world, b) {
  const charted = world.charted.has(b.id);
  // Interaction ring for a body in range.
  if (world.mode === PLAYING && bodyInRange(world, b)) {
    ctx.strokeStyle = charted ? '#7dff9e88' : '#ffb347aa';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r + SCAN_RANGE * 0.55, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // Glow.
  const rg = ctx.createRadialGradient(b.x, b.y, b.r * 0.4, b.x, b.y, b.r * 2.1);
  rg.addColorStop(0, b.glow + '44');
  rg.addColorStop(1, b.glow + '00');
  ctx.fillStyle = rg;
  ctx.beginPath();
  ctx.arc(b.x, b.y, b.r * 2.1, 0, Math.PI * 2);
  ctx.fill();

  if (b.kind === 'station') {
    drawStation(ctx, world, b);
  } else if (b.kind === 'anomaly') {
    drawAnomaly(ctx, world, b);
  } else {
    // Planet disc with shaded limb.
    const pg = ctx.createRadialGradient(b.x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.1, b.x, b.y, b.r);
    pg.addColorStop(0, b.color);
    pg.addColorStop(1, b.dark);
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.clip();
    if (b.id === 'cinder') {
      ctx.fillStyle = '#ff7a2e';
      ctx.beginPath(); ctx.arc(b.x - 8, b.y + 4, 7, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(b.x + 12, b.y - 10, 5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ff9a4d';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(b.x - 18, b.y + 14); ctx.lineTo(b.x + 2, b.y - 2); ctx.lineTo(b.x + 18, b.y + 8); ctx.stroke();
    } else if (b.id === 'thalassa') {
      ctx.strokeStyle = '#9fd8ff88';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(b.x, b.y - 6, b.r * 0.7, 0.3, Math.PI - 0.6); ctx.stroke();
      ctx.beginPath(); ctx.arc(b.x, b.y + 10, b.r * 0.8, Math.PI + 0.2, Math.PI * 2 - 0.3); ctx.stroke();
      ctx.fillStyle = '#bff0ff';
      ctx.beginPath(); ctx.arc(b.x + 10, b.y + 12, 4, 0, Math.PI * 2); ctx.fill();
    } else if (b.id === 'frostmere') {
      ctx.fillStyle = '#ffffffcc';
      ctx.beginPath(); ctx.ellipse(b.x, b.y - b.r * 0.75, b.r * 0.7, b.r * 0.28, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7fb8dd';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(b.x - 14, b.y + 2); ctx.lineTo(b.x - 2, b.y + 16); ctx.lineTo(b.x + 12, b.y + 4); ctx.stroke();
    } else if (b.id === 'verdania') {
      ctx.fillStyle = '#2e7d3a';
      ctx.beginPath(); ctx.arc(b.x - 10, b.y - 6, 12, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(b.x + 12, b.y + 8, 10, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#d8f0ff99';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(b.x, b.y - 12, b.r * 0.75, 0.2, Math.PI - 0.4); ctx.stroke();
    }
    // Night limb.
    ctx.fillStyle = '#00000038';
    ctx.beginPath(); ctx.arc(b.x + b.r * 0.45, b.y + b.r * 0.3, b.r * 0.9, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#ffffff22';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.stroke();
  }

  // Name + charted tick.
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(charted ? `${b.name} ✓` : b.name, b.x, b.y + b.r + 18);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillText(b.tag, b.x, b.y + b.r + 33);
  ctx.textAlign = 'left';
  // Hover ring.
  if (world.hoverBody === b) {
    ctx.strokeStyle = PALETTE.amber;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 6, 0, Math.PI * 2); ctx.stroke();
  }
  // Scan progress ring.
  if (world.scan && world.scan.bodyId === b.id) {
    ctx.strokeStyle = PALETTE.cyan;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r + 12, -Math.PI / 2, -Math.PI / 2 + world.scan.progress * Math.PI * 2);
    ctx.stroke();
  }
}

/** Beaconhome: a ring station with spokes and a docking light. */
function drawStation(ctx, world, b) {
  ctx.strokeStyle = b.color;
  ctx.lineWidth = 7;
  ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#5a6c8f';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 0.55, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + world.time * 0.05;
    ctx.beginPath();
    ctx.moveTo(b.x + Math.cos(a) * b.r * 0.55, b.y + Math.sin(a) * b.r * 0.55);
    ctx.lineTo(b.x + Math.cos(a) * b.r, b.y + Math.sin(a) * b.r);
    ctx.stroke();
  }
  const blink = 0.5 + 0.5 * Math.sin(world.time * 3);
  ctx.fillStyle = `rgba(127, 255, 158, ${0.4 + 0.6 * blink})`;
  ctx.beginPath(); ctx.arc(b.x, b.y, 4, 0, Math.PI * 2); ctx.fill();
}

/** The Whisper: a broken derelict with a pulsing signal. */
function drawAnomaly(ctx, world, b) {
  const pulse = (world.time * 0.6) % 1;
  ctx.strokeStyle = `rgba(201, 167, 255, ${0.7 * (1 - pulse)})`;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(b.x, b.y, b.r + pulse * 34, 0, Math.PI * 2); ctx.stroke();
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(0.6 + Math.sin(world.time * 0.2) * 0.1);
  ctx.fillStyle = b.dark;
  ctx.fillRect(-16, -5, 32, 10);
  ctx.fillStyle = b.color;
  ctx.fillRect(-22, -3, 10, 6);
  ctx.fillRect(10, -7, 6, 14);
  ctx.restore();
  ctx.fillStyle = '#d9bfff';
  ctx.beginPath(); ctx.arc(b.x + 6, b.y - 2, 2.5, 0, Math.PI * 2); ctx.fill();
}

/** An asteroid: grey tumbling rock. */
function drawAsteroid(ctx, a) {
  ctx.save();
  ctx.translate(a.x, a.y);
  ctx.rotate(a.rot);
  ctx.fillStyle = '#6b7280';
  ctx.beginPath();
  for (let i = 0; i < 7; i++) {
    const ang = (i / 7) * Math.PI * 2;
    const rr = a.r * (0.75 + ((i * 37) % 10) / 40);
    const px = Math.cos(ang) * rr, py = Math.sin(ang) * rr;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#4b5563';
  ctx.beginPath(); ctx.arc(-a.r * 0.25, -a.r * 0.15, a.r * 0.25, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** The survey skiff SS Wren, nose to its velocity, flame while thrusting. */
function drawShip(ctx, world) {
  const s = world.ship;
  // Trail particles.
  for (const p of world.particles) {
    ctx.globalAlpha = Math.max(0, p.life * 1.4);
    ctx.fillStyle = '#ffb347';
    ctx.beginPath(); ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(s.angle);
  if (s.thrusting) {
    const fl = 18 + Math.random() * 10;
    const fg = ctx.createLinearGradient(-16, 0, -16 - fl, 0);
    fg.addColorStop(0, '#ffd27a');
    fg.addColorStop(1, '#ff7a2e00');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(-16, -7);
    ctx.lineTo(-16 - fl, 0);
    ctx.lineTo(-16, 7);
    ctx.closePath();
    ctx.fill();
  }
  // Hull: a sleek survey skiff, drawn large enough to read at a glance.
  ctx.fillStyle = '#e8ecf4';
  ctx.beginPath();
  ctx.moveTo(25, 0);
  ctx.lineTo(-11, -12);
  ctx.lineTo(-19, -5);
  ctx.lineTo(-19, 5);
  ctx.lineTo(-11, 12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#3a5a8a';
  ctx.beginPath(); ctx.moveTo(25, 0); ctx.lineTo(-3, -8); ctx.lineTo(-3, 8); ctx.closePath(); ctx.fill();
  // Cockpit.
  ctx.fillStyle = '#7fe3ff';
  ctx.beginPath(); ctx.arc(8, 0, 4.2, 0, Math.PI * 2); ctx.fill();
  // Wing tips.
  ctx.fillStyle = '#ffb347';
  ctx.fillRect(-19, -12, 5, 4);
  ctx.fillRect(-19, 8, 5, 4);
  ctx.restore();
  // Invulnerability blink.
  if (world.invuln > 0 && Math.floor(world.time * 10) % 2 === 0) {
    ctx.strokeStyle = '#ffffff88';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(s.x, s.y, 22, 0, Math.PI * 2); ctx.stroke();
  }
}

/** The star map: bodies, asteroids, ship, course marker, toast. */
function drawMap(ctx, world) {
  drawStar(ctx, world);
  for (const b of BODIES) drawBody(ctx, world, b);
  for (const a of world.asteroids) drawAsteroid(ctx, a);
  // Autopilot course marker.
  if (world.autopilot) {
    const t = world.autopilot;
    ctx.strokeStyle = '#ffb347cc';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(t.x, t.y, 10, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(t.x - 14, t.y); ctx.lineTo(t.x + 14, t.y);
    ctx.moveTo(t.x, t.y - 14); ctx.lineTo(t.x, t.y + 14);
    ctx.stroke();
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = '#ffb34766';
    ctx.beginPath(); ctx.moveTo(world.ship.x, world.ship.y); ctx.lineTo(t.x, t.y); ctx.stroke();
    ctx.setLineDash([]);
  }
  drawShip(ctx, world);
  // Toast line: top-left of the map when a context bar is showing (so it
  // never covers a world's name), else centred near the foot of the map.
  if (world.toast) {
    ctx.font = 'bold 14px system-ui, sans-serif';
    const w = ctx.measureText(world.toast.text).width + 28;
    const inContext = !!nearestBodyInRange(world);
    const x = inContext ? MAP_X : MAP_X + (MAP_W - w) / 2;
    const y = inContext ? MAP_Y + 8 : MAP_Y + MAP_H - 46;
    panel(ctx, x, y, w, 30);
    ctx.fillStyle = PALETTE.text;
    if (inContext) {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(world.toast.text, x + 14, y + 16);
    } else {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(world.toast.text, x + w / 2, y + 16);
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }
  if (world.outOfFuel) {
    ctx.font = 'bold 15px system-ui, sans-serif';
    const text = 'FUEL EMPTY — DOCK AT BEACONHOME NOW (E)';
    const w = ctx.measureText(text).width + 28;
    panel(ctx, MAP_X + (MAP_W - w) / 2, MAP_Y + 8, w, 32, true);
    ctx.fillStyle = PALETTE.bad;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, MAP_X + MAP_W / 2, MAP_Y + 25);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }
}

/** Top HUD: title + objective, fuel/hull bars, resources, charted count. */
function drawHud(ctx, world) {
  ctx.fillStyle = '#070d1cee';
  ctx.fillRect(0, 0, FIELD_W, HUD_H);
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, HUD_H); ctx.lineTo(FIELD_W, HUD_H); ctx.stroke();

  ctx.fillStyle = PALETTE.amber;
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('VELA DRIFT', 16, 24);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText(objectiveText(world), 16, 46);

  bar(ctx, 250, 22, 170, 'FUEL', world.fuel / 120, PALETTE.fuel, Math.round(world.fuel));
  bar(ctx, 250, 48, 170, 'HULL', world.hull / 100, PALETTE.hull, Math.round(world.hull));

  let x = 470;
  x = chip(ctx, x, 24, PALETTE.ore, 'Ore', world.cargo.ore);
  x = chip(ctx, x, 24, PALETTE.crystal, 'Crystal', world.cargo.crystal);
  x = chip(ctx, x, 24, PALETTE.data, 'Data', world.cargo.data);
  x = chip(ctx, x, 24, PALETTE.credit, 'Credits', `${world.credits} cr`);
  // Charted count.
  ctx.fillStyle = chartedCount(world) === chartTotal() ? PALETTE.good : PALETTE.text;
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText(`CHARTED ${chartedCount(world)}/${chartTotal()}`, x + 6, 24);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText(`Best ${formatTime(world.bestMs)}`, x + 6, 46);
  ctx.fillStyle = PALETTE.dim;
  ctx.font = '12px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(isMuted() ? 'M: sound off' : 'M: mute', FIELD_W - 16, 24);
  ctx.fillText('WASD fly · E scan/dock · L land', FIELD_W - 16, 46);
  ctx.textAlign = 'left';
}

/** Right-hand log panel: ship's log + selected body info. */
function drawLog(ctx, world) {
  panel(ctx, LOG_X, LOG_Y, LOG_W, MAP_H);
  ctx.fillStyle = PALETTE.amber;
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText("SHIP'S LOG", LOG_X + 14, LOG_Y + 26);
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.beginPath(); ctx.moveTo(LOG_X + 14, LOG_Y + 36); ctx.lineTo(LOG_X + LOG_W - 14, LOG_Y + 36); ctx.stroke();

  ctx.font = '13px system-ui, sans-serif';
  let y = LOG_Y + 56;
  const shown = world.log.slice(0, 8);
  if (shown.length === 0) {
    ctx.fillStyle = PALETTE.dim;
    ctx.fillText('No entries yet.', LOG_X + 14, y);
    y += 22;
  }
  for (const entry of shown) {
    const stamp = formatTime(entry.at);
    ctx.fillStyle = PALETTE.dim;
    ctx.fillText(stamp, LOG_X + 14, y);
    ctx.fillStyle = PALETTE.text;
    const lines = wrap(ctx, entry.text, LOG_W - 62);
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], LOG_X + 52, y + i * 17);
    }
    y += lines.length * 17 + 8;
    if (y > LOG_Y + MAP_H - 150) break;
  }

  // Selected / hovered body info at the foot of the panel.
  const selId = world.selectedBody || (world.hoverBody && world.hoverBody.id);
  const infoY = LOG_Y + MAP_H - 132;
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.beginPath(); ctx.moveTo(LOG_X + 14, infoY - 8); ctx.lineTo(LOG_X + LOG_W - 14, infoY - 8); ctx.stroke();
  if (selId) {
    const b = bodyById(selId);
    ctx.fillStyle = b.color;
    ctx.beginPath(); ctx.arc(LOG_X + 26, infoY + 8, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillText(b.name, LOG_X + 42, infoY + 13);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(b.tag, LOG_X + 42, infoY + 30);
    const lines = wrap(ctx, b.blurb, LOG_W - 28);
    ctx.fillStyle = PALETTE.text;
    lines.forEach((ln, i) => ctx.fillText(ln, LOG_X + 14, infoY + 52 + i * 16));
    const d = Math.round(distToBody(world, b));
    const status = b.kind === 'station'
      ? (bodyInRange(world, b) ? 'In dock range — press E' : `${d} px away`)
      : world.charted.has(b.id)
        ? `Charted ✓ · ${d} px away`
        : (bodyInRange(world, b) ? 'In range — press E to scan' : `${d} px away`);
    ctx.fillStyle = PALETTE.amber;
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText(status, LOG_X + 14, infoY + 52 + lines.length * 16 + 6);
  } else {
    ctx.fillStyle = PALETTE.dim;
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('Click a world to select it,', LOG_X + 14, infoY + 12);
    ctx.fillText('or hover it to see its story.', LOG_X + 14, infoY + 30);
    ctx.fillText('Scan every world, then dock', LOG_X + 14, infoY + 52);
    ctx.fillText('at Beaconhome to win.', LOG_X + 14, infoY + 70);
  }
}

/** Bottom context bar: what you can do at the nearest in-range body. */
function drawContext(ctx, world) {
  let near = nearestBodyInRange(world);
  if (!near) return;
  // If the nearest body is already charted but another scannable world is
  // in range, show that one — its Scan button is the useful one.
  if (near.kind !== 'station' && world.charted.has(near.id)) {
    const scan = nearestScannable(world);
    if (scan) near = scan;
  }
  const y = MAP_Y + MAP_H - 84;
  const w = 560;
  const x = MAP_X + (MAP_W - w) / 2;
  panel(ctx, x, y, w, 72, true);
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText(near.name, x + 16, y + 24);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText(near.tag, x + 16, y + 44);
  if (world.scan && world.scan.bodyId === near.id) {
    ctx.fillStyle = PALETTE.cyan;
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText(`SCANNING… ${Math.round(world.scan.progress * 100)}%`, x + 16, y + 62);
    const bw = 200;
    rrect(ctx, x + 330, y + 52, bw, 10, 5);
    ctx.fillStyle = '#0a1226'; ctx.fill();
    rrect(ctx, x + 330, y + 52, bw * world.scan.progress, 10, 5);
    ctx.fillStyle = PALETTE.cyan; ctx.fill();
    return;
  }
  let bx = x + w - 16;
  if (near.kind === 'station') {
    button(ctx, 'dock', bx - 130, y + 18, 130, 36, 'DOCK  [E]', true, () => openDock(world));
  } else {
    const charted = world.charted.has(near.id);
    if (near.kind === 'planet') {
      button(ctx, 'land', bx - 130, y + 18, 130, 36, 'LAND  [L]', true, () => tryLand(world, near.id));
      bx -= 142;
    }
    button(ctx, 'scan', bx - 130, y + 18, 130, 36, charted ? 'CHARTED ✓' : 'SCAN  [E]', !charted, () => startScan(world, near.id));
  }
}

/** Dock panel at Beaconhome: refuel, repair, sell. */
function drawDock(ctx, world) {
  const w = 560, h = 330;
  const x = (FIELD_W - w) / 2, y = (FIELD_H - h) / 2;
  ctx.fillStyle = '#050914aa';
  ctx.fillRect(0, 0, FIELD_W, FIELD_H);
  panel(ctx, x, y, w, h, true);
  ctx.fillStyle = PALETTE.amber;
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('BEACONHOME — DOCKED', x + 24, y + 40);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText('Home port services. Cargo sells here; fuel and repairs cost credits.', x + 24, y + 64);
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText(`Fuel ${Math.round(world.fuel)}/120    Hull ${Math.round(world.hull)}/100    Credits ${world.credits} cr`, x + 24, y + 96);
  ctx.fillText(`Cargo: ${world.cargo.ore} ore · ${world.cargo.crystal} crystal · ${world.cargo.data} data`, x + 24, y + 120);
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.beginPath(); ctx.moveTo(x + 24, y + 136); ctx.lineTo(x + w - 24, y + 136); ctx.stroke();
  button(ctx, 'refuel', x + 24, y + 156, 500, 40, `1 — Refuel +50 fuel  ·  10 cr`, world.credits >= 10 && world.fuel < 120, () => dock(world, 'refuel'));
  button(ctx, 'repair', x + 24, y + 206, 500, 40, `2 — Repair +40 hull  ·  8 cr`, world.credits >= 8 && world.hull < 100, () => dock(world, 'repair'));
  const cargo = world.cargo.ore + world.cargo.crystal + world.cargo.data;
  const value = world.cargo.ore * 8 + world.cargo.crystal * 12 + world.cargo.data * 10;
  button(ctx, 'sell', x + 24, y + 256, 500, 40, cargo > 0 ? `3 — Sell all cargo  ·  +${value} cr` : '3 — Sell all cargo  ·  hold is empty', cargo > 0, () => dock(world, 'sell'));
  ctx.fillStyle = PALETTE.dim;
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText('Esc or click outside to undock.', x + 24, y + h - 16);
}

/** Planet surface view: harvest nodes, then launch. */
function drawLanding(ctx, world) {
  const body = bodyById(world.landing.bodyId);
  const sky = { volcanic: ['#2a0f08', '#7a2a10'], ocean: ['#06283d', '#1a5a7a'], ice: ['#0d2436', '#4a7a9e'], jungle: ['#0a2410', '#2a5a2e'] }[body.surface];
  const g = ctx.createLinearGradient(0, 0, 0, FIELD_H);
  g.addColorStop(0, sky[0]);
  g.addColorStop(1, sky[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, FIELD_W, FIELD_H);
  // Stars and a distant sister world in the sky.
  for (const s of world.stars) {
    ctx.globalAlpha = 0.5 + 0.4 * Math.sin(world.time * s.sp + s.tw);
    ctx.fillStyle = '#dfe9ff';
    ctx.beginPath();
    ctx.arc(s.x, (s.y * 0.55) | 0, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const moon = { x: 1020, y: 150, r: 46 };
  const mg = ctx.createRadialGradient(moon.x - 14, moon.y - 14, 6, moon.x, moon.y, moon.r);
  mg.addColorStop(0, '#e8ecf4');
  mg.addColorStop(1, '#8a94a8');
  ctx.fillStyle = mg;
  ctx.beginPath(); ctx.arc(moon.x, moon.y, moon.r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#6b7488';
  ctx.beginPath(); ctx.arc(moon.x - 12, moon.y + 6, 9, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(moon.x + 14, moon.y - 12, 6, 0, Math.PI * 2); ctx.fill();
  // Distant ridges.
  ctx.fillStyle = body.dark;
  ctx.beginPath();
  ctx.moveTo(0, 520);
  for (let i = 0; i <= 8; i++) ctx.lineTo((i / 8) * FIELD_W, 460 + ((i * 53) % 70));
  ctx.lineTo(FIELD_W, FIELD_H);
  ctx.lineTo(0, FIELD_H);
  ctx.closePath();
  ctx.fill();
  // Ground with rocks and craters.
  ctx.fillStyle = body.dark;
  ctx.fillRect(0, 560, FIELD_W, 160);
  ctx.fillStyle = body.color + '44';
  ctx.fillRect(0, 560, FIELD_W, 4);
  ctx.fillStyle = body.color + '55';
  for (const [rx, ry, rr] of [[220, 640, 10], [520, 670, 14], [880, 630, 8], [1150, 680, 12], [60, 690, 9]]) {
    ctx.beginPath(); ctx.arc(rx, ry, rr, 0, Math.PI * 2); ctx.fill();
  }
  // The landed skiff, parked clear of the harvest nodes.
  ctx.save();
  ctx.translate(170, 545);
  ctx.fillStyle = '#e8ecf4';
  ctx.beginPath();
  ctx.moveTo(34, -6); ctx.lineTo(-20, -16); ctx.lineTo(-30, -6); ctx.lineTo(-30, 6); ctx.lineTo(-20, 16); ctx.lineTo(34, 6);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#7fe3ff';
  ctx.beginPath(); ctx.arc(10, -4, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3a5a8a';
  ctx.fillRect(-30, 6, 6, 18);
  ctx.fillRect(18, 6, 6, 18);
  ctx.restore();

  // Header.
  panel(ctx, 16, 16, 560, 64);
  ctx.fillStyle = PALETTE.amber;
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText(`SURFACE — ${body.name.toUpperCase()}`, 32, 42);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText(`Click a ${body.yieldLabel.toLowerCase()} node to harvest it (+2 ${body.yield}).`, 32, 64);
  button(ctx, 'launch', FIELD_W - 196, 16, 180, 48, 'LAUNCH  [L]', true, () => launch(world));

  // Cargo strip.
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText(`Cargo: ${world.cargo.ore} ore · ${world.cargo.crystal} crystal · ${world.cargo.data} data`, 32, 108);

  // Nodes.
  for (const n of world.landing.nodes) {
    const bob = Math.sin(world.time * 2 + n.x) * 4;
    if (n.taken) {
      ctx.strokeStyle = '#7dff9e88';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(n.x, n.y + bob, 14, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#7dff9e';
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('✓', n.x, n.y + bob + 6);
      ctx.textAlign = 'left';
      continue;
    }
    const pulse = 1 + 0.15 * Math.sin(world.time * 3 + n.x);
    const rg = ctx.createRadialGradient(n.x, n.y + bob, 0, n.x, n.y + bob, 34 * pulse);
    rg.addColorStop(0, body.glow + '88');
    rg.addColorStop(1, body.glow + '00');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(n.x, n.y + bob, 34 * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.translate(n.x, n.y + bob);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = body.glow;
    ctx.fillRect(-11, -11, 22, 22);
    ctx.fillStyle = '#ffffffaa';
    ctx.fillRect(-11, -11, 22, 7);
    ctx.restore();
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(body.yieldLabel, n.x, n.y + bob + 34);
    ctx.textAlign = 'left';
  }
  if (world.landing.nodes.every((n) => n.taken)) {
    ctx.font = 'bold 16px system-ui, sans-serif';
    const text = 'All nodes harvested — launch when ready.';
    const w = ctx.measureText(text).width + 28;
    panel(ctx, (FIELD_W - w) / 2, 640, w, 34);
    ctx.fillStyle = PALETTE.good;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, FIELD_W / 2, 658);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }
  if (world.toast) {
    ctx.font = 'bold 14px system-ui, sans-serif';
    const w = ctx.measureText(world.toast.text).width + 28;
    panel(ctx, (FIELD_W - w) / 2, 596, w, 30);
    ctx.fillStyle = PALETTE.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(world.toast.text, FIELD_W / 2, 612);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }
}

/** Title screen: briefing, controls, best time. */
function drawTitle(ctx, world) {
  // Decorative worlds row.
  drawStar(ctx, world);
  for (const b of BODIES.slice(1, 5)) drawBody(ctx, world, b);
  ctx.fillStyle = '#050914b8';
  ctx.fillRect(0, 0, FIELD_W, FIELD_H);
  ctx.fillStyle = PALETTE.amber;
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('VELA DRIFT', FIELD_W / 2, 150);
  ctx.fillStyle = PALETTE.text;
  ctx.font = '22px system-ui, sans-serif';
  ctx.fillText('A survey of the Halcyon Reach', FIELD_W / 2, 190);
  ctx.strokeStyle = PALETTE.amber;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(FIELD_W / 2 - 180, 214); ctx.lineTo(FIELD_W / 2 + 180, 214); ctx.stroke();

  const lines = [
    'You are Mara Venn, survey pilot of the skiff SS Wren.',
    'Chart every world of the Halcyon Reach — scan them, land on them,',
    'harvest what they offer — then bring the survey home to Beaconhome.',
    '',
    'WASD / arrows — fly      E — scan / dock      L — land / launch',
    'Mouse — click a world to set a course, click a node to harvest',
    'Space — brake      M — mute      Esc — close panel',
  ];
  ctx.font = '16px system-ui, sans-serif';
  lines.forEach((ln, i) => {
    ctx.fillStyle = ln === '' ? PALETTE.text : PALETTE.text;
    ctx.fillText(ln, FIELD_W / 2, 256 + i * 28);
  });
  const blink = 0.6 + 0.4 * Math.sin(world.time * 3);
  ctx.globalAlpha = blink;
  ctx.fillStyle = PALETTE.amberBright;
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('CLICK OR PRESS ENTER TO BEGIN', FIELD_W / 2, 512);
  ctx.globalAlpha = 1;
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillText(world.bestMs !== null ? `Best survey: ${formatTime(world.bestMs)}` : 'No survey flown yet — the Reach is waiting.', FIELD_W / 2, 548);
  ctx.fillText('Original game. All art drawn in code; all sound synthesized.', FIELD_W / 2, 576);
  ctx.textAlign = 'left';
}

/** Win / lose panel over the map. */
function drawEnd(ctx, world, won) {
  ctx.fillStyle = '#050914c8';
  ctx.fillRect(0, 0, FIELD_W, FIELD_H);
  const w = 620, h = 380;
  const x = (FIELD_W - w) / 2, y = (FIELD_H - h) / 2;
  panel(ctx, x, y, w, h, won);
  ctx.textAlign = 'center';
  ctx.fillStyle = won ? PALETTE.good : PALETTE.bad;
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText(won ? 'SURVEY COMPLETE' : 'SURVEY FAILED', FIELD_W / 2, y + 64);
  ctx.fillStyle = PALETTE.text;
  ctx.font = '17px system-ui, sans-serif';
  if (won) {
    ctx.fillText('Every world of the Halcyon Reach is charted,', FIELD_W / 2, y + 104);
    ctx.fillText('and the survey is home safe at Beaconhome.', FIELD_W / 2, y + 130);
  } else {
    ctx.fillText(world.loseReason === 'fuel'
      ? 'Fuel exhausted — the Wren drifts silent in the dark.'
      : 'Hull breached — the Wren is lost among the stars.', FIELD_W / 2, y + 104);
    ctx.fillText('The Reach keeps its secrets… this time.', FIELD_W / 2, y + 130);
  }
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText(`Time ${formatTime(world.elapsedMs)}    Charted ${chartedCount(world)}/${chartTotal()}    Fuel ${Math.round(world.fuel)}    Hull ${Math.round(world.hull)}`, FIELD_W / 2, y + 178);
  ctx.fillText(`Cargo ${world.cargo.ore} ore · ${world.cargo.crystal} crystal · ${world.cargo.data} data    Credits ${world.credits} cr`, FIELD_W / 2, y + 206);
  ctx.fillText(`Best survey: ${formatTime(world.bestMs)}`, FIELD_W / 2, y + 234);
  const blink = 0.6 + 0.4 * Math.sin(world.time * 3);
  ctx.globalAlpha = blink;
  ctx.fillStyle = PALETTE.amberBright;
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillText('PRESS R TO FLY AGAIN', FIELD_W / 2, y + 300);
  ctx.globalAlpha = 1;
  button(ctx, 'again', FIELD_W / 2 - 110, y + 318, 220, 44, 'FLY AGAIN  [R]', true, () => startGame(world));
  ctx.textAlign = 'left';
}
