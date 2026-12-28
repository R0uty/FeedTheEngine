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
| `src/game` | Phaser scenes, camera, input, sprites, effects | read models, commands, `data`, `shared` |
| `src/ui` | React HUD, build bar, inspector, menus | read models, commands, `data`, `shared` |
| `src/app` | Start-up, the clock driver, wiring | everything |

Create folders when a milestone needs them. Do not scaffold empty ones.

## Interfaces

- **Commands** are plain typed objects, queued and applied at the next tick boundary, also while paused, so players can build during a pause. After it is applied, each reports success or a typed rejection reason that the UI can show. Placement previews call the same validation function.
- **Render view** is a read-only view of the current state plus the previous belt positions, so Phaser can interpolate.
- **HUD model** is a small summary (stock, rates, power, Engine progress, selected building) copied into Zustand at most 5 times per second.
- Commands and the HUD model are plain data, so the simulation can move to a Web Worker later. The render view would then need its own transfer format. Move only if profiling shows a need.

## Clock

`src/app` drives the simulation. Rendering never determines production.

- Fixed 20 ticks per second at 1x. Speeds: paused, 1x, 2x, 4x.
- Pause and speed are controls of this clock, not simulation commands or state. A pause command could never be undone, because no tick would run to apply it.
- An accumulator converts elapsed time into ticks, at most 10 per frame. Extra time is dropped, so a slow computer slows the game down instead of freezing it.
- **The factory pauses while the tab is hidden** and does not catch up afterwards. Browsers throttle hidden tabs, so anything else would be unreliable. From Milestone 4, hiding the tab also triggers an autosave.

## World and view

- Square integer grid. X grows east, Y grows south.
- The view is top-down orthographic. Sprites are drawn at a slight angle, but logic and picking use the plain grid.
- The first map is 256 x 256 tiles in 32 x 32 chunks. Chunks are for rendering and culling; simulation results do not depend on them.

## Persistence

- A save is `{ version, savedAt, state }`, validated by Zod on load. `savedAt` is added outside the simulation.
- Milestone 2 has serialization and a round-trip test. Milestone 4 adds IndexedDB, autosave, migrations and recovery.
- Autosave rotates three slots, so a corrupt save falls back to the previous one. A save that fails validation is reported and kept, never deleted.

## Performance targets

Measured by a benchmark scene and recorded with the machine used. These are targets, not claims.

- 1,000 active machines and 10,000 belt items: mean tick under 4 ms
- Same factory at 1920 x 1080: 60 FPS
- 4x speed allows 12.5 ms of wall time per tick, rendering included

Profile before optimizing.
