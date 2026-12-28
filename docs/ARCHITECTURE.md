# Architecture

The simulation is the only authority on gameplay state. Everything else sends it commands or displays it.

```text
React UI ----commands----> +------------+ <---- src/data (definitions)
Phaser   ----commands----> | simulation | <---- src/world (grid, terrain, deposits)
React UI <---HUD model---- |            |
Phaser   <---render view-- +------------+ <---> src/saves (serialized state)
```

## Layers

| Layer | Owns | May import |
|---|---|---|
| `src/data` | Definitions and their Zod schemas | `shared` |
| `src/world` | Coordinates, occupancy, terrain, deposits, generation | `data`, `shared` |
| `src/simulation` | Tick, commands, machines, belts, power, Engine | `world`, `data`, `shared` |
| `src/saves` | Save format, migrations, IndexedDB | `simulation` types, `shared` |
| `src/game` | Phaser scenes, camera, input, tools, sprites, effects | read models, commands, `world`, `data`, `shared` |
| `src/ui` | React HUD, build bar, inspector, menus | read models, commands, `data`, `shared` |
| `src/app` | Start-up, the clock driver, wiring | everything |

Create folders when a milestone needs them. Do not scaffold empty ones.

## Interfaces

- **Commands** are plain typed objects, queued and applied at the next tick boundary, also while paused, so players can build during a pause. After it is applied, each reports success or a typed rejection reason that the UI can show. Placement previews call the same validation function, `checkPlacements` in `src/world`, which also checks that the Core can pay.
- **Render view** is a read-only view of the current state plus the previous belt positions, so Phaser can interpolate. The previous positions are how far each item moved in the last tick (`itemMovement`), which is derived and not saved.
- **Links between belts and the power networks** are derived from the state and rebuilt when a building changes.
- **Production rates** cover the last minute. They are sampled from the lifetime statistics and are neither state nor saved.
- **HUD model** is a small summary (stock, rates, power, Engine progress, details of the selected building) copied into Zustand at most 5 times per second, and at once after an action of the player.
- **Tool model** says what the player is doing: the chosen tool, why the preview cannot be built, and the selected building. It comes from `src/game/tools.ts`, not from the simulation, and is published only when it changes, so it can follow a click at once.
- Commands, the HUD model and the tool model are plain data, so the simulation can move to a Web Worker later. The render view would then need its own transfer format. Move only if profiling shows a need.

## Clock

`src/app` drives the simulation. Rendering never determines production.

- Fixed 20 ticks per second at 1x. Speeds: paused, 1x, 2x, 4x.
- Pause and speed are controls of this clock, not simulation commands or state. A pause command could never be undone, because no tick would run to apply it.
- An accumulator converts elapsed time into ticks, at most 10 per frame. Extra time is dropped, so a slow computer slows the game down instead of freezing it.
- **The factory pauses while the tab is hidden** and does not catch up afterwards. Browsers throttle hidden tabs, so anything else would be unreliable. From Milestone 4, hiding the tab also triggers an autosave.

## World and view

- Square integer grid. X grows east, Y grows south.
- The view is top-down orthographic. Sprites are drawn at a slight angle, but logic and picking use the plain grid.
- The first map is 256 x 256 tiles. Terrain is drawn by Phaser's GPU tilemap layer as a single quad, so it needs no chunks. WebGL is required.
- Terrain and deposits are generated from the seed in the state and never change, so saves hold only the seed. Once saves exist (Milestone 4), changing the generator needs a save-version decision.
- `WorldCamera` is the only place that converts between screen and world. Zoom levels are 0.25x, 0.5x, 1x and 2x.

## Persistence

- A save is `{ version, savedAt, state }`, validated by Zod on load. `savedAt` is added outside the simulation.
- Milestone 2 has serialization and a round-trip test (`src/saves/saveGame.ts`), but nothing is stored yet. Milestone 4 adds IndexedDB, autosave, migrations and recovery.
- Autosave rotates three slots, so a corrupt save falls back to the previous one. A save that fails validation is reported and kept, never deleted.

## Performance targets

Measured with `src/app/benchmarkFactory.ts` (`/?benchmark=factory` on the development server) and recorded with the machine used. These are targets, not claims.

- 1,000 active machines and 10,000 belt items: mean tick under 4 ms
- Same factory at 1920 x 1080: 60 FPS
- 4x speed allows 12.5 ms of wall time per tick, rendering included

Profile before optimizing.

| Date | Measurement | Result |
|---|---|---|
| 2026-12-28 | 10,000 moving sprites, all in view, over the map. 1920 x 1080, Chromium, Radeon RX 9070 XT | 60 FPS, the display limit; p95 frame 16.7 ms. A fast GPU: weaker ones are not measured |
| 2026-12-28 | Tick of the benchmark factory: 1,000 machines, all working, and 10,384 belt items, all moving. 4,000 ticks timed one by one after 600 to warm up. Node 22, Ryzen 7 9800X3D | Mean 0.36 ms, p95 0.48 ms |
| 2026-12-28 | The same factory with all belt rings (about 10,000 items) and part of the machines in view, 1920 x 1080, Chromium, Radeon RX 9070 XT | 60 FPS, the display limit, at 1x and 4x; p95 frame 16.8 ms. Fast hardware: slower computers are not measured |
