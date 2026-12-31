# Architecture

The simulation is the only authority on gameplay state. Everything else sends it commands or displays it.

```text
React UI ----commands----> +------------+ <---- src/data (definitions)
src/game ----commands----> | simulation | <---- src/world (grid, terrain, deposits)
React UI <---HUD model---- |            |
src/game <---render view-- +------------+ <---> src/saves (serialized state)
```

## Layers

| Layer | Owns | May import |
|---|---|---|
| `src/data` | Definitions and their Zod schemas | `shared` |
| `src/world` | Coordinates, occupancy, terrain, deposits, generation | `data`, `shared` |
| `src/simulation` | Tick, commands, machines, belts, power, Engine | `world`, `data`, `shared` |
| `src/saves` | Save format, migrations, IndexedDB | `simulation` types, `shared` |
| `src/game` | The picture of the world, camera, input, tools, effects, sound | read models, commands, `world`, `data`, `shared` |
| `src/game/render` | Drawing with WebGL 2. It knows nothing of the game, see [The renderer](#the-renderer) | `shared` |
| `src/ui` | React HUD, build bar, inspector, menus | read models, commands, `data`, `shared` |
| `src/app` | Start-up, the clock driver, wiring | everything |
| `tools/art` | Draws `public/assets`, or makes them from painted pictures. Not part of the game | `src/game/ground`, `data`, `world`, `shared` |

Create folders when a milestone needs them. Do not scaffold empty ones.

## Interfaces

- **Commands** are plain typed objects, queued and applied at the next tick boundary, also while paused, so players can build during a pause. After it is applied, each reports success or a typed rejection reason that the UI can show. Placement previews call the same validation function, `checkPlacements` in `src/world`, which also checks that the Core can pay.
- **Render view** is a read-only view of the current state plus the previous belt positions, so that the renderer can interpolate. The previous positions are how far each item moved in the last tick (`itemMovement`), which is derived and not saved.
- **Links between belts and the power networks,** one set for each kind of power, are derived from the state and rebuilt when a building changes.
- **Planets.** `Planet` in `src/simulation/planet.ts` holds what is derived for one planet: its map, links, networks and ground. `Simulation` holds one or two of them, and what they share: the tick, the Engine, statistics and technologies. When a planet is left, `depart` (`src/simulation/departure.ts`) works out the state on the next one without changing the old, and `Simulation` builds everything derived anew from it, as when a save is loaded.
- **The planet in view** (`src/app/viewedPlanet.ts`) stands between the simulation and the tools and the renderer. They see one planet and do not know that there is another. Which one is in view is not part of the state, and each keeps its own camera position.
- **The ground** (`Ground` in `src/simulation/corruption.ts`) says which tiles are corrupted. It is worked out from the discs and the Wards with power, never stored as tiles. Which tiles a disc covers is in `src/world/disc.ts`, as a planet without a game shows its old corruption too.
- **Production rates** cover the last minute. They are sampled from the lifetime statistics and are neither state nor saved.
- **HUD model** is a small summary (stock, rates, power, Engine progress, research, where a journey stands, the next step of the guide, details of the selected building) copied into Zustand at most 5 times per second, and at once after an action of the player.
- **The guide** (`src/simulation/guide.ts`) works out the next useful step from the state and the rates. It returns plain data; the words are in `src/ui/guideText.ts`. What concerns Rime is in `src/simulation/expedition.ts`. It keeps nothing and changes nothing. `src/app/steadyGuide.ts` holds back hints that waver, so that the line does not flicker.
- **The manual** (`src/ui/Manual.tsx`) tells only of what the rules of the game offer. In the menu, where no game runs, those are the rules of a journey. Its words are in `src/ui/manualText.ts`, which works out every number from `src/data`. `src/ui/Sprite.tsx` cuts its pictures out of the sheets of the game. Which picture shows a building is decided by `pictureOf` in `src/game/look.ts`, which `src/app` passes in.
- **Tool model** says what the player is doing: the chosen tool, why the preview cannot be built, and the selected building. It comes from `src/game/tools.ts`, not from the simulation, and is published only when it changes, so it can follow a click at once.
- **Saves model** lists the saves and any problem with them. It comes from `src/app/saveKeeper.ts` and is published after each change.
- Commands, the HUD model, the tool model and the saves model are plain data, so the simulation can move to a Web Worker later. The render view would then need its own transfer format. Move only if profiling shows a need.

## Clock

`src/app` drives the simulation. Rendering never determines production.

- Fixed 20 ticks per second at 1x. Speeds: paused, 1x, 2x, 4x.
- Pause and speed are controls of this clock, not simulation commands or state. A pause command could never be undone, because no tick would run to apply it.
- An accumulator converts elapsed time into ticks, at most 10 per frame. Extra time is dropped, so a slow computer slows the game down instead of freezing it.
- **The factory pauses while the tab is hidden** and does not catch up afterwards. Browsers throttle hidden tabs, so anything else would be unreliable. Hiding the tab also triggers an autosave.

## World and view

- Square integer grid. X grows east, Y grows south.
- The view is top-down orthographic. Sprites are drawn at a slight angle, but logic and picking use the plain grid.
- Every map has a `Grid` (`src/world/grid.ts`), and whatever depends on its shape asks that: see [The grid](SIMULATION.md#the-grid). Square and round maps lie in 256 x 256 tiles. A round planet has a radius of 124, and beyond it `terrainAt` gives `null`, as outside the grid. `src/world/character.ts` holds what makes planets differ, and `src/game/planetEdge.ts` draws the smooth edge, the air and the stars. `src/game/planetGround.ts` says which pictures lie on each tile. It looks once in 20 ticks whether the corruption changed, and then changes only the tiles that differ.
- Terrain and deposits are generated from the seed, the kind of map and planet and, on a belt, the landing. They never change, so saves hold only these. Crystal and then mass graves are placed last and only on free ground, so they moved nothing. Tests pin the ground of several seeds of the flat kinds and of seven belts with a landing (`beltPinned.test.ts`), because changing the generator would move the ground under saved factories.
- **A planet on a belt is made in two steps.** `makePlanet` (`src/world/belt.ts`) makes all that does not depend on the landing and remembers the last 12. `landOn` makes the `WorldMap` for a place: it changes the ore and never the ground. `src/world/landing.ts` is the only judge of places: for the generator, which tries up to 32 times until enough of them are allowed, and for whoever asks later. `judge` answers in words, never with a position of ore. Whoever holds a `BeltPlanet` can see the ore in it, so only these two files may read more than its ground and old corruption.
- `FieldMap` in `src/world/fields.ts` works out which tiles of a deposit belong together, once for each map. What was taken from them is state, and `Fields` in `src/simulation/fields.ts` keeps it. The renderer darkens the ore of empty fields as far as it was in sight. How much is left goes to the HUD with the model that is published at most 5 times per second.
- The map of Rime comes from the same seed with a salt of its own, so it changed nothing at home. Both maps have the same size.
- `WorldEye` (`src/game/camera.ts`) is what `WorldView` and the input need of a camera: `BallCamera` for a planet with a belt, `WorldCamera` for every other map. Each says which part of the world is in view, and which point of it lies under the pointer, if any. For `WorldCamera`, zoom levels are 0.25x, 0.5x, 1x and 2x. Beyond the last one, a round planet is seen from afar. The camera keeps its place meanwhile, and tools get no pointer. For a ball, `WorldInput` (`src/game/input.ts`) decides when a button is pressed whether that is for the tools or spins the planet, and `Tools` is told when it is seen from afar (`setAfar`): it rests, but for a drag that is still under way, and publishes `isResting` for the hint line.
- **The globe** (`src/game/globe.ts`) is a small WebGL shader of its own on its own canvas, shown when a round planet is seen from afar and when any planet breaks up (`src/game/farView.ts`). A planet with a belt is seen from afar as it is played. `paintPlanet` gives it one pixel for each tile. The middle of the map faces the viewer at first, and its edge comes together on the far side. The mountains on it are made up.
- **The tech tree** (`src/ui/TechTree.tsx`) covers the whole window while the game goes on behind it. It keeps the keys of tools and camera from the game, as nobody could see what they do.
- **The star map** (`src/ui/StarMap.tsx`) is shown before a new game, after a departure and, only to look at, during a game. It asks `Sky` (`src/shared/planet.ts`), which `src/app` wires, for systems and pictures. `src/game/planetDiscs.ts` draws each planet from its real map with the shader of the globe, all on one hidden canvas, because browsers allow only a few with a graphics context.
- **The landing screen** (`src/ui/Approach.tsx`) has an element of its own for the planet, so it never shares `#world` with a game. It asks `Sky.approach`, which `src/app/approach.ts` wires: `OrbitView` draws, turns and tells the tile under the marker, `judge` and `choosePlace` decide. Each tile is judged once, for the outline and the words together. `Approaching.judge` returns the whole verdict, and the screen shows only the reason until the place is marked. Whoever opens the screen gives it `land`, which asks `judge` afresh, and `back`. `land` returns a promise: of a reason if the Engine cannot land there, or of `null` once it has landed. Until then, and after it, the screen takes no input. If the promise is rejected, the screen can be used again. Until new games begin on a belt, only `src/app/showPlanet.tsx` opens it, for `?planet=<number>` during development.
- **What was in sight** is part of the state. `Sight` in `src/world/sight.ts` keeps it, one bit for each tile. `Search` in `src/simulation/search.ts` says where a machine has room on a deposit as far as the player can know, and else which way leads there. The renderer leaves out ore that was not in sight, instead of only darkening it, and the tools do not name it.

## The renderer

`src/game/render` draws and knows nothing of the game. Its files import only each other, `src/shared` and Zod, not even the rest of `src/game`, and no other package. Lint rules enforce this.

| File | Does |
|---|---|
| `context.ts` | Holds the WebGL 2 of a canvas. Compiles shaders, uploads pictures, draws rectangles |
| `projection.ts` | Says where a point of the map lies on the screen, flat or on a ball |
| `atlas.ts` | Reads the list of the sprite sheets |
| `cut.ts` | Says into which pieces large pictures, shapes and lights are cut on a ball, and which can be seen |
| `batch.ts` | Draws pictures from the sheets in the order in which they were added |
| `groundPass.ts` | Draws the ground |
| `lightPass.ts` | Paints light and dark, and lays them over the world |
| `ballScreen.ts` | Says in which squares of the screen belt, caps and sky of a ball can be seen, and where the ground hardly bends |
| `capPass.ts` | Draws the caps, the air and the stars of a ball |
| `ballLight.ts` | Sun and air of a ball, for all that is drawn of it |
| `shapes.ts` | Draws lines, rectangles, circles and triangles |

The rest of `src/game` says what is drawn. `WorldView.ts` loads the files and runs the frames of a game, `OrbitView.ts` those of a planet with a belt on which no game is played yet. Each has its canvas from `stage.ts`, which also looks after a lost graphics context. `buildingsView.ts`, `overlay.ts`, `planetGround.ts`, `planetEdge.ts` and `fog.ts` each fill in a part.

- **WebGL 2 is required.** Where it is missing, `src/app/main.tsx` says so and starts nothing.
- **One place decides where a map point lies on the screen:** `projection.ts`. All shaders in `src/game/render` that draw something of the map take `onScreen` or `onBall`, or the reverse, `underScreen`, from it. In even squares (below), `ballScreen.ts` asks it for nine points and passes a sum on to the shader. The globe does not: its shader wraps the map onto a ball with an `onMap` of its own. The camera gives `projection.ts` the part in view. `WorldCamera.toWorld` finds the point under the pointer with a sum of its own. A unit test compares it with `toScreen`, the same sum as `onScreen` but in TypeScript. No unit test runs the shaders. Browser tests check at every zoom level that the highlight is drawn under the pointer.
- **A ball is seen through `BallView`,** a flat map through `FlatView`. `Projection` is either. Every part of the renderer knows both. A flat map runs through the same shaders as before there were balls.
- **On a ball, everything is counted from what the camera looks at,** the tile there as a whole number and the rest in pixels. The numbers of a shader are too coarse to count from the middle of the ball: at 2x, the ground would tremble. Compared with `underPoint` and `toScreen` on 2026-12-31, the shaders were off by at most 0.01 pixels, with and without a graphics card.
- **On a ball, large things are cut into pieces** of at most 2 tiles (`Cut`), as the graphics card draws flat between corners and the ground is round: whole, the Engine would float up to 8 pixels off its ground. Neighbours reckon the same numbers for the corners they share, so no gap opens. Circles, rings and outlines are cut too, but each piece knows the whole form, so the lines stay round. Lights are soft and are cut into pieces of 4 tiles, from afar more. Pieces that cannot be seen are not packed, but for those of wires: these are kept while the view moves.
- **Columns have no first name on a ball.** Each shader takes the copy of a column nearest to the middle of the view. Only what joins two places, such as a wire, has to ask the grid for the shorter way (`Grid.across`).
- **`BallCamera`** (`src/game/ballCamera.ts`) keeps the ground under the pointer in a drag and with the wheel. It solves for the row to look at (`rowToLookAt`), then shifts the column. The tilt gives way from an altitude of 1.5 radii until the whole planet is in view, as a tilted ball would leave the screen. Whoever uses it (`WorldInput` for a game, `OrbitView` without one) calls `spin` in every frame of a drag, then `update`. What both share of mouse and keys is in `src/game/gestures.ts`.
- **A ball is drawn in squares of the screen,** each only with the shaders that it needs. Without a graphics card, a pixel that a shader leaves out costs as much as one that it draws. So without one, squares are looked for in which the map bends so little that a short sum of where a pixel is in the square says which ground lies there, off by 0.14 pixels at most (`even` in `ballScreen.ts`). They take a third off the time of the ground. With a card, looking for them would cost more than it saves. With a card, two sizes of a picture are mixed for each pixel. Without one (`Context.isSlow`), ground and caps read the nearest size alone, which saves about a fifth of the time and cannot be told apart in pictures.
- **The layers, from below:** first the ground with its borders, corruption and ore, then the edge of a round planet, both in `WorldView`. The rest is in `Brushes.draw` (`src/game/brushes.ts`): what stands on the ground (conveyors, items, machines from north to south, ports), light and dark, glows, wires, sparks, smoke, ash or snow, barges, the preview of what is about to be built, outlines and reach, and markers. So nothing from the glows on is darkened by it.
- **Light and dark on a ball.** The night of a ball is part of the light, so that fires and lights shine through it: ground, caps and buildings are drawn in full daylight, then the light pass multiplies day, night, lights and dark over them, and leaves out what the air hides. The sky comes after it and covers what stands beyond the horizon. Of what is drawn over the light, wires, smoke and barges are darkened by the night. All of it fades into the air towards the horizon and is gone behind it. The texture of the dark repeats in the east and west, and goes on over the caps until it is as dark as where nobody has been. Haze and flakes belong to places on the ball, not to the view, and are left out from afar.
- **The ground is one rectangle over the screen.** For each pixel the shader looks up which pictures lie on that tile, in one texture that holds the grids of all layers. So it needs no chunks. Only rows that changed are sent again.
- **Pictures are rectangles of four vertices with an index buffer, not instances.** Without a graphics card, each instance costs about 5.4 microseconds, however small it is, and a large factory shows thousands of items. All sheets are bound at once, so within a layer a new call is needed only where the blending changes.
- **One pixel of the canvas for each pixel of the screen.** `WorldView` reads size and `devicePixelRatio` in every frame. Camera, pointer and projection count in CSS pixels. Two things are soft and have fewer: the light has one pixel for 8 x 8 CSS pixels, and the globe at most 900 on each side.
- **What is on the GPU is kept apart from what it is made of.** Pictures, tile grids and the dark stay in ordinary memory. Everything that the world has on the GPU is in one object, `OnGpu` in `WorldView.ts` and in `OrbitView.ts`, together with the notes of what was sent. The globe holds its own, in `globe.ts`. What is packed for the GPU (`Packer`, `ShapeList`, `TileGrid`) knows no WebGL, so tests run in Node.
- **A browser may take the graphics context away,** for example when the driver starts again. `OnGpu` is then dropped, the canvas is hidden, and the game goes on. When the context returns, a new `OnGpu` is made and fills itself. If that takes more than 5 seconds, a notice tells the player that the world cannot be drawn. The factory still runs and is saved as usual, and the notice goes away once the world is drawn again. The same notice comes when drawing fails for another reason. The globe has a context of its own and is made anew in the same way. If the driver refuses it, the console says so, there are only stars from afar and no pictures on the star map, and the game goes on.
- **A file that cannot be loaded is asked for twice.** What is still missing then is left out of the picture, and the rest is drawn. `WorldView` tells `src/app`, and a line in the HUD (`src/ui/MissingPictures.tsx`) tells the player. It stays until the page is loaded again.

## Pictures, effects and sound

- **What moves follows the simulation.** Every picture, puff of smoke, spark and flicker is computed from the tick and the fraction towards the next one, never from a clock. A pause therefore freezes everything, which a browser test checks. Only the globe turns on, a ball that was let go spins, and the farewell runs, with the time of the frames. Extractors and assemblers turn with the progress of their craft.
- **Darkness is one layer.** `src/game/render/lightPass.ts` draws every light into a small picture, which is multiplied over the world. The fog is laid over that small picture too (`src/game/fog.ts`). `src/game/mood.ts` says how dark it is and what hangs in the air.
- **Smoke, sparks and light keep no state.** `src/game/effects.ts` computes them for what is in view. Only two things are remembered for them, by `src/game/buildingsView.ts`: the warmth of each fire, which rises and falls over 1.5 seconds, and when the Engine last completed a stage, for the flare after it.
- **The shape of a conveyor** follows from what feeds it and is worked out when a building changes.
- **Sound** is played by `src/game/sound.ts` through one `AudioContext`, opened at the first click or key, as browsers demand. A worker computes the samples then, because the longest take over 30 ms. There is one loop per kind of machine, as loud as the number of them working in view, not one per machine. A pause and a hidden tab are silent.
- **Volume and the other settings** belong to the browser. `src/app/volumeStorage.ts` and `src/app/settingsStorage.ts` keep them in `localStorage`; they are not part of a save.

## Persistence

- A save is `{ version, savedAt, state }`, as JSON text. `savedAt` is added outside the simulation. `src/saves/saveGame.ts` reads the version, runs the migrations and validates with Zod. `src/app/openSave.ts` then checks that the factory is possible and tries one tick on a copy.
- **Changing the state** needs a higher `SAVE_VERSION` and a migration. So does changing the world generator for existing seeds. **On a belt, the rules for landing are part of the generator:** they decide which try becomes the planet, and where the first four ores and the Core lie. So this holds for `LANDING` and `landingShare` in `src/data/landing.ts`, for what `judge` and `firstOres` make of them, and for the numbers in `src/world/character.ts` and `src/world/start.ts`. Whoever changes one keeps the old rule for old saves and raises the version. To store the number of the try would not be enough. The files `tests/fixtures/save-v*.json`, one for every version, are never regenerated and must always open.
- Saves are records in IndexedDB (`src/saves/saveStore.ts`): three manual slots, three autosave slots, five for the last autosave of games that were left, one for each game from before its last departure, and one for each later planet from which the player went back. Each record says which game it belongs to. Of a save on a belt, the list also gives all that a new game on the same ground needs: the system, the planet and the landing. `src/app/saveKeeper.ts` decides what is opened and which slot is written.
- **Autosave** runs every minute and when the tab is hidden, reloaded or closed, into the oldest autosave slot, and only if something changed. A browser that is closed altogether does not wait for IndexedDB, so a save made while the page is being hidden also goes to `localStorage`, and the next start moves it into its slot. If the browser crashes or is ended by force, up to a minute is lost.
- **On start** the menu lists the saves and starts nothing (`src/ui/Menu.tsx`). Continue opens the newest one. One that cannot be opened is reported and moved out of its slot, so nothing overwrites it, and the next one is tried. Saves of a newer version are treated the same but not called damaged.
- **Before a departure** the game is saved as `departure`, or as `departure-<game>` if another game's save is there. The overload is sent after that. If the save failed, `Tools` holds it and publishes `isUnsaved`; the next confirmation saves again and sends it either way.
- **Going back to an earlier save** is still the same game, so its autosaves would replace the planets reached since. Before anything is saved, the last save of each such planet moves from its autosave or `left-1` to `left-5` slot to `left-<game>-<order>`. Two departures lead to two planets, told apart by the tick and the statistics of the arrival, the planet and the landing; one that was played on replaces only itself. If the move fails, the player is told, no autosave uses that slot, and every autosave tries again.
- **From one planet to the next** the page starts again, so the renderer never swaps a planet. At countdown 0 `GameLoop` stops and calls `onLeaving`; that state is autosaved, so a page closed now, or on the star map, gets there again. `Farewell` in `src/game/farewell.ts` says what is seen when, and runs only with frames that are shown. Then the star map takes the place of the game. Once the player has chosen, `SaveKeeper.carryOn(planet, at)` lets nothing save the old planet any more, works out the next one, autosaves it, and puts its text into `history.state`, which works without storage. The new page opens that text and clears it, at once if the state is stored already. A tab that was closed in between and is restored later still has the text, so it carries the highest `order` given to a save before the hand-over, also to one that failed, as the next start may recover it: if the same game has a save above that which can be opened, the text is dropped (`SaveKeeper.lookUp`). One gap remains: if the saves at the hand-over failed and none was recovered, the first save made in another tab gets that same `order`, and only the second counts as later. If the browser takes no text, the save is opened instead; if neither is possible, the map stays, says so and can try again.
- **Menu and Load** inside a game autosave it and then reload the page, which shows the menu or opens the chosen save. If that autosave fails, the game is not left.
- **Deleting** a save removes its record for good, in the menu or during a game, after a question on the button. The game that is played goes on and is autosaved again. A later save on the same page never gets the `order` of a deleted one.
- Only one tab may save, guarded by a Web Lock. A second tab, or a browser without storage, plays without saving and says so.
- The benchmark and `?planet=<number>` neither load nor save a game. The latter begins with the choice of a place and then plays a real game without a store, which `SaveKeeper` says (`trial`). Both are there during development only.

## Performance targets

Measured with `src/app/benchmarkFactory.ts` (`/?benchmark=factory` on the development server, `/?benchmark=belt` for the same factory on a ball) and recorded with the machine used. These are targets, not claims.

- 1,000 active machines and 10,000 belt items: mean tick under 4 ms
- Same factory at 1920 x 1080: 60 FPS
- 4x speed allows 12.5 ms of wall time per tick, rendering included

Profile before optimizing.

**Known limit:** at a pixel ratio of 2 without a graphics card, a large factory takes about 175 ms a frame. Measured on 2026-12-31 with the present renderer: the benchmark factory at 1920 x 1080 CSS pixels, so 3840 x 2160 of the screen, Ryzen 7 9800X3D, one run each at 0.25x, 0.5x and 1x, 170 to 179 ms, while a game was running. See decision 208.

All times of frames in the table below up to 2026-12-30 were measured with the previous renderer, Phaser (decision 205). They say nothing about the present one. Times of ticks do not depend on it.

| Date | Measurement | Result |
|---|---|---|
| 2026-12-28 | 10,000 moving sprites, all in view, over the map. 1920 x 1080, Chromium, Radeon RX 9070 XT | 60 FPS, the display limit; p95 frame 16.7 ms. A fast GPU: weaker ones are not measured |
| 2026-12-28 | Tick of the benchmark factory: 1,000 machines, all working, and 10,384 belt items, all moving. 4,000 ticks timed one by one after 600 to warm up. Node 22, Ryzen 7 9800X3D | Mean 0.36 ms, p95 0.48 ms |
| 2026-12-28 | The same factory with all belt rings (about 10,000 items) and part of the machines in view, 1920 x 1080, Chromium, Radeon RX 9070 XT | 60 FPS, the display limit, at 1x and 4x; p95 frame 16.8 ms. Fast hardware: slower computers are not measured |
| 2026-12-28 | The same factory with the art of Milestone 5, all rings in view at 0.25x, without the display limit. 1920 x 1080, Chromium, Radeon RX 9070 XT | Mean frame 3.9 ms, p95 4.5 ms, longest 5.8 ms. Before the art 2.5, 2.8 and 6.7 ms. 60 FPS allows 16.7 ms |
| 2026-12-28 | Drawing a new game at 1280 x 720 without a graphics card (software rendering), Ryzen 7 9800X3D | 16 to 19 ms per frame. The three ground layers as GPU layers took 54 ms |
| 2026-12-28 | Turning the state into text for a save, median of 50. Node 22, Ryzen 7 9800X3D | 0.08 ms for the stage 4 factory (51 KB), 1.7 ms for the benchmark factory (1 MB). The browser writes it in the background |
| 2026-12-28 | The benchmark factory after Milestone 6, same computer. Tick in Node 22; frames as in the row for Milestone 5 | Tick mean 0.32 ms, p95 0.44 ms. Frame mean 4.0 ms, p95 4.5 ms, longest 6.9 ms |
| 2026-12-28 | The benchmark factory after Milestone 7, same computer and method. It has no infernal buildings | Tick mean 0.35 ms, p95 0.49 ms. Frame mean 4.1 ms, p95 4.6 ms, longest 7.5 ms |
| 2026-12-28 | The benchmark factory after Milestone 8, same computer and method. It has no Demon Engines | Tick mean 0.37 ms, p95 0.51 ms. Frame mean 4.0 ms, p95 4.6 ms, longest 7.2 ms |
| 2026-12-28 | The same with 20 Demon Forges, 20 Wards and 40 patches of corruption added | Tick mean 0.60 ms, p95 0.69 ms. Frame mean 4.2 ms, p95 5.0 ms, longest 21.3 ms: a single frame is late when so much corruption is drawn anew, which happens at most once in 20 ticks |
| 2026-12-28 | The benchmark factory after Milestone 9, same computer and method. It has one planet | Tick mean 0.42 ms, p95 0.58 ms. Frame mean 4.4 ms, p95 5.0 ms, longest 8.2 ms |
| 2026-12-28 | The finished scripted game on both planets (`save-v5.json`), same method for the tick | Mean 0.10 ms, p95 0.11 ms |
| 2026-12-29 | The benchmark factory with round planets and the start menu, same computer and method for the frames. The tick was not timed on its own | Frame mean 4.5 ms, p95 5.1 ms, longest 8.3 ms |
| 2026-12-29 | A new game at 1920 x 1080 without a graphics card, on the planet with the most lava of 900 (398559) and on an ordinary one (2) | Frame mean 56 and 60 ms, so the lava is not what costs time |
| 2026-12-29 | The benchmark factory with globe and fog, same computer and method for the frames | Frame mean 4.6 ms, p95 5.4 ms, longest 9.2 ms |
| 2026-12-29 | Planet 398559 at 1920 x 1080 without a graphics card, before and after the fog, two runs of each in turn, median of 70 frames | 51.7 and 53.4 ms before, 51.4 and 51.4 ms after |
| 2026-12-29 | Before and after the painted menu and panels, two runs of each in turn, 1920 x 1080, same computer. Without the display limit where there is a graphics card | Benchmark factory: median 2.3 and 2.4 ms before, 2.3 and 2.3 ms after. A game with Settings open, without a graphics card: 116 and 136 ms before, 116 and 90 ms after, while other programs were running |
| 2026-12-29 | Planet 398559 at the start of a game, as ash before and green after, 1920 x 1080, same computer, runs in turn, median frame. Other programs were running, so only the comparison counts | With a graphics card and without the display limit: 1.5, 1.2 and 1.4 ms before, 1.1, 0.8 and 1.0 ms after. Without a graphics card: 230, 305 and 220 ms before, 223 and 216 ms after |
| 2026-12-29 | Before and after the painted buildings, two runs of each in turn, 7 seconds each. Benchmark factory, 1920 x 1080, headless Chromium without the display limit, Radeon RX 9070 XT | Median frame 1.5 ms in all four; mean 1.54 and 1.53 ms before, 1.57 and 1.55 ms after. The sheets weigh 18.0 MB instead of 13.8 |
| 2026-12-29 | The benchmark factory before and after the first departure (`6f0bf4c` and `25955c0`), runs in turn, same computer. It is a linked game, without ore fields or a Gate. Tick in Node 22, eight runs of each. Frames at 1920 x 1080 with all belt rings in view, headless Chromium without the display limit, six runs of each, 7 seconds each | Tick mean 0.42 to 0.44 ms before, 0.42 to 0.44 after. Frame mean 5.46 to 5.59 ms before, 5.47 to 5.61 after; p95 6.1 to 6.5 and 6.2 to 6.3. The difference is smaller than that between two runs |
| 2026-12-29 | Tick of `save-v8-factory-later.json`, a game on both planets, before and after the same, six runs of each | Mean 0.113 to 0.117 ms before, 0.116 to 0.127 after |
| 2026-12-29 | Tick of the scripted journey on Cinder while the Gate is being built up: 852 buildings, most of them conveyors | Mean 0.06 ms, p95 0.08 ms |
| 2026-12-30 | The benchmark factory before and after the Research Lab, runs in turn, same computer. It has no Lab. Tick in Node 22, four runs of each. Frames at 1920 x 1080, headless Chromium without the display limit, three runs of each, 7 seconds each | Tick mean 0.56 to 0.59 ms before, 0.56 to 0.59 after. Frame mean 1.64 to 1.70 ms before, 1.66 to 1.71 after |
| 2026-12-31 | The benchmark factory with the previous renderer, Phaser (`75e2470`), and with our own (`07a81a9`), three runs of each in turns, 7 seconds each. 1920 x 1080, pixel ratio 1, headless Chromium, development builds, Radeon RX 9070 XT, without the display limit. No other program took more than a sixth of a processor thread | Mean frame of each run, Phaser and then ours. At 0.25x: 3.07 to 3.10 ms and 1.04 to 1.08. At 0.5x: 1.58 to 1.63 and 0.46 to 0.48. At 1x: 1.11 to 1.14 and 0.30 to 0.31 |
| 2026-12-31 | The same without a graphics card (SwiftShader), Ryzen 7 9800X3D, with the display limit, so that no frame is shorter than 16.7 ms. Also planet 398559 at the start of a game, at 0.5x, production builds | Mean frame of each run, Phaser and then ours. At 0.25x: 74.1 to 87.7 ms and 39.9 to 40.0. At 0.5x: 61.7 to 63.4 and 36.7 to 37.6. At 1x: 52.9 to 62.9 and 37.0 to 45.1. The planet: 47.1 to 51.0 and 32.5 to 33.3 |
| 2026-12-31 | Making a planet on a belt, all six of systems 1 to 300, three runs. Node 22, Ryzen 7 9800X3D, nothing else running | Mean 19 ms, median 16, p95 51, worst 134. The first one, before the code is warm: 29 ms. Judging a place: mean 0.01 ms, worst 0.25. Choosing one for the player: 15 ms |
| 2026-12-31 | A planet with a belt, turning slowly (`OrbitView`), without a graphics card (SwiftShader), three runs. 1920 x 1080, headless Chromium, Ryzen 7 9800X3D, with the display limit, a planet of ash with old corruption | Mean frame of each run. At 1x: 45.7 to 46.8 ms. At 0.6x, tilted by 35 degrees: 44.0 to 44.7. At the edge of a cap, the costliest place: 45.0 to 52.0 at 2x, 44.9 to 51.3 at 1x. The whole planet: 28.8 to 29.1. The bound is 55. With two sizes of the pictures mixed for each pixel it was 54.9 to 57.4, 53.0 to 53.7, 58.4 to 58.7 and 33.5 to 34.1. With a Radeon RX 9070 XT: at most 1.0 |
| 2026-12-31 | The benchmark factory on a ball (`/?benchmark=belt`) and on the flat map, in turns, three runs each, 7 seconds each. The same machines and items. On the belt, half of the Extractors stand further east and all else 32 rows further north. 1920 x 1080, pixel ratio 1, headless Chromium, development builds, Ryzen 7 9800X3D, without a graphics card (SwiftShader), with the display limit | Mean frame of each run, flat and then on the ball. At 0.25x: 39.0 to 39.3 ms and 47.7 to 49.0. At 0.5x: 36.0 to 36.1 and 53.3 to 54.7. At 1x: 35.6 to 40.6 and 44.2 to 44.6. At 0.5x while the view moves: 43.4 to 44.1 and 55.8 to 57.3. The whole planet: 41.6 to 42.6. The bound is 1.6 times the flat map, the worst was 1.5 |
| 2026-12-31 | The same with a Radeon RX 9070 XT, without the display limit. Also the flat map before there were buildings on a ball (`50c5720`) | Before, flat, ball. At 0.25x: 1.04 to 1.05 ms, 1.16 to 1.17 and 2.06 to 2.08. At 0.5x: 0.43 to 0.44, 0.49 to 0.50 and 2.28 to 2.30. At 1x: 0.29 (two runs only), 0.33 and 1.31 to 1.32. At 0.5x while the view moves: flat 0.84 to 0.85, ball 3.19 to 3.25. The whole planet: 2.24 to 2.28. Without a card, the flat map took the same time as before |

**The page to load,** measured on 2026-12-31 with the same two commits: what an empty browser receives, headers included, two visits of each, production builds.

| Server | Moment | Phaser | Our renderer |
|---|---|---|---|
| `vite preview`, which compresses text | The menu | 1.08 MB | 0.68 MB |
| | First picture of a new game on a green planet | 24.55 and 24.56 MB | 24.14 and 24.16 MB |
| One that compresses nothing and lets nothing be used again | The menu | 2.62 MB | 1.10 MB |
| | First picture of the same game | 39.59 MB | 24.82 and 24.84 MB |

After that picture only the worker for the sound came, 5 KB that are not counted here. 22.9 MB are the PNG sheets of sprites, borders, corruption and ore. On the second server, the game with Phaser loaded four of them twice.
