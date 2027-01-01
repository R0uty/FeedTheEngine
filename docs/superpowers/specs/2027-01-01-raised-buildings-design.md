# Buildings with height

**Status: approved by the owner on 2027-01-01, built by 2027-01-02.** One thing differs: without a graphics card, or with the setting off, poles and items have no shadow (DECISIONS.md, 237).

## Intent

The owner, 2027-01-01: "how do we make our sprites look more 3d on a ball they are now flat". After a trial with the Engine, the Core and the Furnace: "what about other structures?", and then "Plan it".

On a ball, every building should stand up from the ground: when the view is tilted, and when it is looked at from above.

Everything below this line was proposed here. It replaces one point of the [design of the ball](2026-12-30-planet-as-a-ball-design.md), which named buildings with real height as not a goal.

**Not goals:** 3D models, other rules or sizes of buildings, other pictures for the flat maps of older games, a view tilted further than today's 35 degrees.

## Approaches

| | For | Against |
|---|---|---|
| Shadows only | Little work, costs almost no speed | Still flat when tilted |
| **Raise the painted pictures with a height map (proposed)** | Keeps the painted look. Shown to work in the trial, as the pictures already show the southern walls | Costs speed. Sides that no picture shows are only darker |
| 3D models | Right from every side | About 20 models with moving parts, another renderer, and another look |

**How it works:** a height map says how high each point of a picture is. The building is drawn as a stack of thin slices, from the ground up, and each slice shows only what is at least that high.

## What each structure gets

| Structure | Height |
|---|---|
| Engine, Core, Furnace | As in the trial, with finer height maps |
| Arc Furnace, Soul Forge, Research Lab, Generator, Infernal Generator, Blight Beacon, Storage | Walls and corner posts, and what stands on them: dome, press, wheel, tusk |
| Extractor, Deep Extractor, Maw, Demon Gate | A raised rim, and a pit that lies below the ground |
| Assembler, Demon Forge | Walls, and the arm and the hammer above the floor |
| Power Pole, Infernal Pole | The picture stands upright, as it is painted from the front. Wires hang from its top |
| Splitter, Junction | A low box above the conveyor |
| Conveyors | Flat, as there are thousands of them and raised ones would hide things. Items lie a little higher, with a small shadow |
| Ore, crystal, graves | Flat. They are ground to build on |
| Heater, Barge Pad, dead Engine | Unchanged. They exist only on flat maps |

Every raised structure casts a shadow to the south-east and is darker at its foot. Fire, smoke and sparks start at the height of the chimney or the mouth that they come from.

## Rules for the view

1. **Nothing is hidden while building.** With a tool in hand, buildings sink flat within a fifth of a second, and rise again after it. Conveyors behind them can then be seen, and everything lies where it will be built.
2. **Without a tool, a click takes the building that is seen there,** also at its tower. Today it takes the tile below the pointer.
3. **Marks stay readable.** The arrows for items lie on the ground in front of the walls, or at the top where a wall would hide them. Outlines stay on the ground.
4. **From afar, buildings are flat.** They sink as the view zooms out, from 32 to 16 pixels for a tile. In the trial they became dark wedges at the edge of the planet. So they are flat at the end of a planet too, when it bursts.
5. **Flat maps stay as they are.**

## Speed

Measured in the trial at 1920 x 1080 with hundreds of raised Furnaces in view, Radeon RX 9070 XT: 2.6 ms a frame before, 5.1 ms after. Without a graphics card about 68 ms before, 150 to 190 ms after.

- Without a graphics card, there are only shadows. The game knows that already (`isSlow`).
- A setting "Raised buildings" turns them off, for weak graphics cards. It is on by default.
- Fewer slices where a building is small on the screen.
- **Limits:** with all structures raised, the benchmark factory takes at most 8 ms a frame on that card. Without a card, it takes at most 10% longer than today. If a limit cannot be kept, the owner is asked.

## How it is built

- **Height maps are made by `npm run art`,** from shapes in `tools/art`: one for each building, not for each of its frames, all on one sheet at half the size. The shadows are made from them.
- **Only `src/game`, its settings and `tools/art` change.** The simulation, saves and the rules of placing are untouched.
- **Pictures from Astra** are asked for only where the present one does not look good raised. That may be the Assembler and the poles.

## Steps

Each ends with before and after pictures for the owner.

1. **The ground work:** slices, shadows, sinking, clicks, the setting, and the Engine, the Core and the Furnace
2. **Seven machines and buildings like the Furnace**
3. **Pits:** Extractor, Deep Extractor, Maw and Demon Gate
4. **Moving parts:** Assembler and Demon Forge
5. **Poles and wires, Splitter, Junction, and items on conveyors**
6. **Measure, run all tests, update the documents**

## Done when

- Every structure above is raised, at every stage and in every moving frame, and nothing flickers while the view moves, also across the line where the belt meets itself.
- A conveyor behind the Engine can be seen and built with a tool in hand at full tilt.
- A click on a tower or a chimney opens that building.
- A test compares pictures of a flat map before and after: they are the same.
- The limits for speed hold, and the figures are in `docs/ARCHITECTURE.md`.
- `docs/ART_DIRECTION.md`, `docs/DECISIONS.md` and the manual say what changed.
