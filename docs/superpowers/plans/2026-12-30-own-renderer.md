# A renderer of our own: plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans or superpowers:subagent-driven-development, task by task. Steps use checkboxes.

**Goal:** Slice 1 of the [design](../specs/2026-12-30-planet-as-a-ball-design.md): the game draws itself with WebGL 2 instead of Phaser, and looks and plays as before. There is no ball to see yet.

**Architecture:** `src/game/render/` knows WebGL and nothing of the game: textures, batches of pictures, the ground, light and shapes. `WorldView` takes the place of `WorldScene` and says what to draw. Where a point of the map lies on the screen is decided in one place, `projection.ts`, so that slice 2 adds the ball there and nowhere else. The globe from afar (`farView.ts`, `globe.ts`) stays as it is until slice 2.

**Tech stack:** WebGL 2, TypeScript. No new dependency, and `phaser` goes.

## Global constraints

- The rules of `AGENTS.md`. The simulation, the state and saves are not touched, and the save version stays 11.
- Everything drawn follows from the tick and its fraction, never from a clock. A pause freezes the picture.
- `src/game/render/` imports nothing from `src/data`, `src/world` or `src/simulation`.
- No change to artwork, colours, zoom levels, keys or mouse.
- Work on branch `ball`. Nothing is merged or pushed.
- Slow checks run in parts, side by side, but never two that measure speed.

## What is so today

- `sprites.json` has 7 sheets of 2048 x 2048. No picture on them is trimmed or turned, and the game never turns one.
- Phaser makes smaller copies only of sheets whose sides are powers of two. So sprites, `borders.png`, `corruption.png` and `deposits.png` are read with `LINEAR_MIPMAP_LINEAR`, but `borders-green.png` (2048 x 1152) and every `ground` sheet with `LINEAR` alone. To look as before, each sheet keeps its way.
- As GPU layers, three ground layers took 54 ms without a graphics card, against 16 to 19 ms with one. The ground pass must not repeat that.
- Tests look for exactly one canvas in `#world` until the planet is seen from afar. So the light is a framebuffer, not a second canvas.

## Review focus

Each has a test in the task that owns the code.

- The graphics context is lost and comes back, as when a laptop wakes: the world is drawn again without a reload. (7)
- The window changes its size, or moves to a screen with another pixel ratio: sharp, not stretched, and the pointer finds the right tile. (7)
- The tab was in the background for minutes: no jump, and no error. (7)
- A linked game switches between Cinder and Rime: each has its own ground, dark, ore and corruption, also after ore was found meanwhile. (6)
- A picture is missing on the sheets: one error in the console, and the rest is drawn. (2)

## Tasks

### Task 1: Pictures of today's game to compare with

**Files:** none in the repository. A script and its pictures lie in the scratchpad, as they belong to a renderer that goes.

- [ ] `trial/` moves to the scratchpad, and its server is stopped.
- [ ] A script opens a save with Playwright's clock held still, so that every run stops at the same tick and fraction. It photographs these at 1280 x 720: `save-v11`, `save-v8-factory-later` (Cinder and Rime), `save-v5`, a green planet at its start, the edge of a round planet, a built Demon Gate, a selected Power Pole, a selected Ward, a Maw about to be placed on allowed and forbidden ground, and demolishing. Each at 0.25x, 0.5x, 1x and 2x, with and without calmer effects.
- [ ] It runs twice on today's game. Expected: both sets are the same, byte for byte. If not, what still moves is found first.
- [ ] Speed of today's game, measured as in the last row of the table in `docs/ARCHITECTURE.md`: the benchmark factory with a graphics card, and the same factory and planet 398559 at 1920 x 1080 without one. Three runs each.

### Task 2: Textures and batches

**Files:** create `src/game/render/context.ts`, `projection.ts`, `atlas.ts`, `batch.ts`; test `tests/unit/atlas.test.ts`, `tests/unit/projection.test.ts`

**Produces:**
```ts
// context.ts
class Context { readonly gl: WebGL2RenderingContext; program(vertex: string, fragment: string): WebGLProgram; texture(image: TexImageSource, smaller: number): Texture }
interface Texture { readonly texture: WebGLTexture; readonly width: number; readonly height: number }
// projection.ts: what the screen shows, in world pixels, and the GLSL for both directions
// All in CSS pixels, as camera and pointer are; `ratio` says how many pixels of the canvas each has.
interface Projection { left: number; top: number; zoom: number; width: number; height: number; ratio: number }
const ON_SCREEN: string;    // vec4 onScreen(vec2 world)
const UNDER_SCREEN: string; // vec2 underScreen(vec2 pixel)
function toScreen(p: Projection, x: number, y: number): { x: number; y: number }
// atlas.ts
interface Frame { sheet: number; x: number; y: number; w: number; h: number }
function readAtlas(json: unknown): { images: string[]; frames: ReadonlyMap<string, Frame> }
// batch.ts
type Blend = 'normal' | 'add' | 'screen' | 'multiply';
class Batch { // pictures in the order in which they are added; what it packs is tested without WebGL
  add(name: string, x: number, y: number, look?: { originX?; originY?; scale?; tint?; alpha?; blend?: Blend }): void;
  draw(projection: Projection): void; // empties it
}
```

- [ ] Tests: every frame of `public/assets/sprites.json` is read with its sheet; a broken atlas is refused, and so is a trimmed or turned picture; `toScreen` agrees with `WorldCamera.toWorld` there and back at all zoom levels.
- [ ] One quad for each picture, drawn as instances. The instance says which of the sheets it is on, and all sheets are bound at once, so a new draw call is needed only when the blend changes. The shader takes its derivatives before it picks the sheet.
- [ ] Alpha is premultiplied. Blends: normal `ONE, ONE_MINUS_SRC_ALPHA`; add `ONE, ONE`; screen `ONE, ONE_MINUS_SRC_COLOR`; multiply `DST_COLOR, ONE_MINUS_SRC_ALPHA`.
- [ ] Sprites use smaller copies of the sheet between levels, as today.
- [ ] An unknown name is reported once with `console.error` and left out. A test proves that the next picture is still drawn.
- [ ] A page in the scratchpad draws real sprites with every blend, tint, alpha and scale at 0.25x to 2x. There is no GL error, and someone has looked at the screenshot.
- [ ] Commit.

### Task 3: The ground in one pass

**Files:** create `src/game/render/groundPass.ts`; test `tests/unit/tileGrid.test.ts`

**Produces:**
```ts
class TileGrid { constructor(width: number, height: number); set(x: number, y: number, tile: number, tint?: 0 | 1): void; get(x: number, y: number): number }
class GroundPass { draw(layers: readonly { sheet: Texture; tiles: TileGrid }[], projection: Projection): void }
```

- [ ] One rectangle over the screen. For each pixel the shader finds the tile, looks up its number in an integer texture, and reads that place on the sheet. Layers from below: ground, borders, corruption, deposits, as `DEPTH` has them today.
- [ ] The tile number comes first, and a sheet is read only where there is a tile.
- [ ] Each sheet is read as today: `ground` at full size, the others with the level computed from the zoom, never one that the driver guesses, or thin lines appear between tiles (decision 63).
- [ ] `tint` 1 darkens the ore of an empty field with today's `SPENT`.
- [ ] Only rows that changed are sent again.
- [ ] A page in the scratchpad draws the real ground of an ash, a green and a Rime planet at every zoom. No GL error, no lines between tiles, and someone has looked at the screenshots.
- [ ] Speed gate: ground alone at 1920 x 1080 without a graphics card, all zoom levels, against today's ground alone. If it is slower, borders, corruption and deposits become quads of the visible tiles, drawn as instances.
- [ ] Commit.

### Task 4: Light, dark and shapes

**Files:** create `src/game/render/lightPass.ts`, `shapes.ts`; modify `src/game/fog.ts`, `src/game/planetEdge.ts`

**Produces:**
```ts
class LightPass { begin(projection: Projection, ambient: number): void; add(x, y, radius, colour, strength, frame?): void; cover(dark: Texture): void; end(): void }
class Shapes { line(points: readonly Point[], width, colour, alpha?): void; rect(x, y, w, h, colour, alpha?): void; outline(x, y, w, h, width, colour): void; circle(x, y, radius, colour, alpha?): void; ring(x, y, radius, width, colour): void; triangle(a, b, c, colour, alphas): void; clear(): void; draw(projection: Projection): void }
```

- [ ] The light is painted at one pixel for eight of the screen, with `screen`, then the dark over it, then all of it is multiplied over the world, exactly as `LightLayer` does. The step of eight is in CSS pixels.
- [ ] `Shapes` keeps what it was given until `clear()`. There is one for the edge of each planet, one for the wires and one for the overlay; only the last is filled anew for every frame.
- [ ] `batch.ts` multiplies with `DST_COLOR, ONE_MINUS_SRC_ALPHA`, as Phaser does, so that what is transparent changes nothing.
- [ ] Edges of shapes are as smooth as today.
- [ ] `fogOf`, `edgeRadius` and `stars` stay as they are, so their tests do too. Only what draws them changes. The old classes stay beside the new code until task 6, as the game still uses them.
- [ ] A page in the scratchpad draws light over the ground of task 3, with the dark on top, and every shape. No GL error, and someone has looked at the screenshots.
- [ ] Commit.

### Task 5: The world, without tools

**Files:** create `src/game/WorldView.ts`, `src/game/buildingsView.ts`; modify `src/app/main.tsx` only for a switch that goes in task 6

**Produces:** `class WorldView`, with the options that `WorldSceneOptions` has today. `WorldSource` keeps its shape.

- [ ] `WorldView` holds camera, input, hover and the loop. `buildingsView.ts` holds buildings, items, wires, fire, smoke, barges and flakes. Neither is longer than 400 lines.
- [ ] Order from below, as in today's `DEPTH`: ground, planet edge, conveyors, items, machines by their southern edge (the burning Engine right after the dark one), ports, light, glows, wires, sparks, smoke, flakes, barges, preview, overlay, markers.
- [ ] What is out of view is not added to a batch.
- [ ] A loop of our own with `requestAnimationFrame`. `aria-busy` becomes `false` once all pictures are there.
- [ ] `WorldScene` stays the one that players get. In a development build, `?renderer=own` opens the new one.
- [ ] The pictures of task 1 without selection, preview or demolishing are taken again at a pixel ratio of 1. Expected: on average a colour differs by at most 2 of 255, and no square of 32 x 32 pixels by more than 8. Every picture over that is looked at, and the cause is fixed or written down with the reason.
- [ ] Commit.

### Task 6: Tools, planets and the farewell

**Files:** create `src/game/overlay.ts`; modify `src/game/WorldView.ts`, `src/game/createWorldView.ts`, `src/app/main.tsx`, `src/game/fog.ts`, `src/game/planetEdge.ts`; delete `src/game/WorldScene.ts`, `imagePool.ts`, `lightLayer.ts`, `spriteBenchmark.ts`

**Produces:** `createWorldView(options: WorldViewOptions): void`

- [ ] `overlay.ts` holds previews, outlines, reach, warmth and crosses. The ports of a preview lie above all buildings of the preview.
- [ ] Switching planets, the view from afar, the farewell and all sounds work as today. The ground, dark, ore and corruption of both planets are kept.
- [ ] The switch of task 5 goes, and everybody gets the new one. Nothing in `src` imports Phaser any more. `?benchmark` goes with the file that needs it, `?benchmark=factory` stays.
- [ ] All pictures of task 1 are taken again, with the same limits as in task 5.
- [ ] All unit and browser tests pass.
- [ ] Commit.

### Task 7: What a browser does to a page

**Files:** modify `src/game/WorldView.ts`, `src/app/main.tsx`; test `tests/e2e/world.spec.ts`

- [ ] Browser test: `WEBGL_lose_context` takes the context away and gives it back. The picture after is the one before, while paused, and there is no error.
- [ ] Browser test: with a pixel ratio of 2 and after a change of size, a click selects the building under the pointer, and the canvas has as many pixels as the screen. Today it has one for each CSS pixel, so this is sharper on purpose, and costs more there.
- [ ] Browser test: a hidden page that comes back goes on without an error.
- [ ] The message for a browser without WebGL asks for WebGL 2.
- [ ] Commit.

### Task 8: Phaser goes

**Files:** modify `package.json`, `package-lock.json`, `vite.config.ts`, `eslint.config.js`, `tests/unit/boundaries.test.ts`, `tests/e2e/helpers.ts`, `AGENTS.md` (rules 1 and 4, stack), `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `docs/DECISIONS.md`

- [ ] The lint rule that keeps Phaser out of other layers now keeps `src/game/render` out of them, and `src/data`, `src/world` and `src/simulation` out of `src/game/render`. The boundary tests prove both.
- [ ] The documents no longer name `?benchmark`, which measured Phaser.
- [ ] `grep -ri phaser src tests package.json` finds nothing.
- [ ] Decisions: our own renderer (replaces 1, 30 and the reason of 119), the ground in one pass (replaces 59), and the ball (replaces 131). `ROADMAP.md` gets a section for the ball with both slices.
- [ ] Commit.

### Task 9: All checks

- [ ] Typecheck, lint, both halves of the unit tests, all browser tests, and the long playthrough with the mouse.
- [ ] The speed of task 1 is measured again. Expected: no slower than the slowest run before, with and without a graphics card. If it is, the cause is found with a profile before anything is changed. The result goes into `ARCHITECTURE.md`, with the size of the page to load.
- [ ] The game is played in a running browser: build, connect, demolish, switch planets, zoom out to the globe, open the tech tree.
- [ ] Report, and wait for the owner before slice 2.
