# Vela Drift

An original top-down space exploration game for the make.fun
best-space-exploration-game bounty. Mara Venn pilots the survey skiff
SS Wren across the Halcyon Reach: chart every world, harvest what each
one offers, and bring the survey home to Beaconhome.

## Story

The Halcyon Reach is uncharted — five worlds around the star Halcyon,
plus a derelict broadcasting one repeating note. The Wren is small,
fast, and thirsty: fuel burns with every burn of the thrusters, and
the rocks between the worlds do not forgive. Chart them all, and come
home.

## How to play

- **Fly:** WASD or arrow keys to thrust (fuel burns while thrusting);
  Space brakes. Or click anywhere on the map to set a course and let
  the autopilot fly there. Click a world to fly toward it.
- **Scan:** near a world, press E (or click SCAN). A scan takes 2 s
  and charts the world, logging its discovery and paying data.
- **Land:** near a planet, press L (or click LAND) to touch down.
  Click the three resource nodes to harvest them, then LAUNCH.
  The Whisper derelict is too unstable to land on — scan only.
- **Dock:** near Beaconhome, press E (or click DOCK). Refuel (+50 for
  10 cr), repair (+40 hull for 8 cr), sell cargo (ore 8, crystal 12,
  data 10 cr each).
- **Goal:** chart all five bodies — Cinder, Thalassa, Frostmere,
  Verdania, The Whisper — then dock at Beaconhome to win.
- **Lose:** fuel reaches zero away from Beaconhome (adrift), or hull
  reaches zero (asteroids and the star's corona hurt).
- **Keys:** M mutes, Esc closes a panel, R restarts after winning or
  losing.

## The worlds

1. **Cinder** — volcanic world, ember ore in its magma vents.
2. **Thalassa** — ocean world; bioluminescent tides, the first sign
   of native life in the Reach.
3. **Frostmere** — ice world; frost crystals humming in the glaciers.
4. **Verdania** — jungle world under triple cloud bands; spore data.
5. **The Whisper** — a derelict probe from a forgotten expedition,
   its archive intact.

## File structure

```
main.ts                  Node 22 entry: copies game/ + screenshots/ to /output, writes dossier.json
serve.ts                 Dev static server: node serve.ts -> http://localhost:8080
vendor/makefun-game.ts   make.fun dossier library (copied unchanged from the kit)
game/index.html          Canvas + status line, loads src/main.js as a module
game/src/config.js       Tuning numbers, palette, field size, body definitions
game/src/audio.js        All sound, synthesized with WebAudio (no audio files)
game/src/story.js        Scan / land / dock rules, discoveries, objective text
game/src/world.js        State machine: flight, scanning, landing, docking, win/lose
game/src/input.js        Pointer + keyboard input, hover tracking, click dispatch
game/src/render.js       All painting: starfield, worlds, ship, HUD, log, panels
game/src/shots.js        ?shot= staging via the real action handlers
game/src/main.js         Boot, fixed-step loop, ?shot= handling, __shotReady
screenshots/             4 JPEGs (first by name is the cover)
```

Screenshot staging: open `?shot=start|play|land|end&seed=N` — each stage
runs the real scan / land / harvest / dock handlers to reach that scene,
paints it, freezes ambient time, and sets `window.__shotReady = true`
after 2 paints.

## Credits

Original work, written for this bounty. All art is painted in code on
canvas and all sounds are synthesized with WebAudio — no external assets,
no network requests, no copied game, art, sounds, or names. MIT licensed.
