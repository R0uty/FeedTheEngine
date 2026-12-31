# The planet as a ball: plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development or superpowers:executing-plans, task by task. Steps use checkboxes.

**Status: approved by the owner on 2026-12-31.** Built task by task, with a review after each.

**Goal:** Slice 2 of the [design](../specs/2026-12-30-planet-as-a-ball-design.md): the player chooses where to land on a 3D planet, builds on it, spins it, and sees it break up.

**Architecture:** The rules get a third kind of map, `belt`, and ask a small `Grid` whatever depends on the shape. Making a planet and landing on it are two steps, so the planet can be shown before anyone lands. The renderer gets a second projection beside the flat one, and everything drawn goes through one of the two.

**Tech stack:** TypeScript, WebGL 2, React. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-30-planet-as-a-ball-design.md`

## What the owner can see, and when

The work does not stop for these. They are shown while it goes on, and what the owner says is taken in.

1. **After task 3:** a real planet of ash or moss, to spin and to zoom from space down to the ground. Nothing stands on it yet. It opens at an address for development, `?planet=<number>`.
2. **After task 8:** choosing the place, with everything that is told about it.
3. **After task 10:** the whole game on the ball.

Until task 10, new games start on today's round map, so the game can be played after every commit.

## Calls made here, for the owner to check

1. **When tools rest.** The design says: once a tile is smaller than 8 pixels. In a window 1080 pixels high, a tile still has 8 when the whole planet is in view, and more in a higher window. A left drag would never spin it there. So tools rest when a tile is smaller than 8 pixels **or the whole planet is in view**.
2. **A fifth reason for "you cannot land here".** The design has four: lava, too near a pole, old corruption, cut off by lava. A place can also fail because the first four ores do not fit: **"No room for the first ore fields here"**. Hidden crystal and graves never refuse a place by lying under it (owner, 2026-12-31): a refusal on open ground would give them away. What lies under the Engine, the Core or the first ores is lost.
3. **Sharpness without a graphics card.** If the ground is too slow there otherwise (task 3), it changes between its picture sizes in steps instead of smoothly. That saves roughly 15 to 20 ms for each frame. With a card it is always smooth.
4. **Keys for the tilt:** Page Up and Page Down.

## Measured before writing this

Throwaway sketches, outside the repository.

| Question | Answer |
|---|---|
| Does every planet offer enough places? | Yes. 300 systems for each kind, then 1,000 more Scarred and 500 Rich planets with old corruption 32 tiles apart: none below its share |
| Are 10% possible on Scarred planets with eight fields of each? | Yes, if each amount of lava gets two arrangements of fields and corruption. With one, 3 of 300 failed. The most tries needed were 23 |
| Do kinds of terrain stay different, although lava is taken away? | Yes. In the middle, "seas" keep 15 to 27% lava, plains 12 to 16%, highlands 9 to 10%, pools 7 to 11% |
| What does a planet cost? | 40 to 90 ms on average with several scripts side by side, as more than half need more than one try |
| Can the ball be drawn without a graphics card? | At 1920 x 1080 the ground took 34 to 46 ms, against 30 to 32 flat, with sizes in steps and without the caps. With both caps and smooth sizes in one shader: 73 to 97. Smooth sizes with the caps apart were not timed. Single runs, so the numbers are rough. With a card: under 1 ms |

## Global constraints

- The rules of `AGENTS.md`. No sine, cosine, latitude or longitude in `src/simulation`, `src/world` or `src/data`.
- Belt: **384 x 124 tiles**, column 0 beside column 383. The ball's radius is 384 / 2π tiles.
- **Square and round maps, linked games and Rime do not change:** the same ground, hashes and pictures. Save version 11 and older open on their flat maps.
- Everything drawn in the world follows from the tick and its fraction, never from a clock. Camera, landing screen and farewell may use time.
- `src/game/render/` imports nothing from `src/data`, `src/world` or `src/simulation`.
- No new picture files. North is always up.
- The save version rises once, to **12**.
- Work in the worktree on branch `ball`. Nothing is merged or pushed.
- After each task: types, lint, unit tests and its own browser tests. All browser tests from task 6 on, the long playthrough in tasks 10 and 11. Slow checks run in parts, but never two that measure speed.
- Each task updates the canonical docs that it changes.

## Review focus

Each has a test in the task that owns the code.

- A line of conveyors is dragged across the meeting line: it takes the short way, every tile faces the next, and the preview matches what is built. (1, 9)
- A journey saved in version 11 departs: it lands on a ball, and going back to the old save still shows the flat map. (4, 10)
- The player types system numbers quickly, or presses "Another" many times: no freeze, and the planets shown belong to the last number. (10)
- The graphics context is lost on the landing screen, or the page is reloaded there after a departure: the planet comes back, and the choice can still be made. (8, 10)
- A click or drag beside the ball, in space or on a cap: nothing is built, nothing jumps, no error. (3, 7)

## Tasks

### Task 1: The grid

**Files:** create `src/world/grid.ts`, `tests/unit/grid.test.ts`. Modify `src/world/{sight,placement,fields,ports,power,beltLine,generateWorld}.ts`, `src/simulation/{planet,power,logistics,corruption,cold,search,guide,expedition}.ts`, `src/shared/guide.ts`, `src/shared/planet.ts`, and what uses `WorldMap.size` in `src/game`, `src/saves` and the tests.

**Produces:**
```ts
// shared/planet.ts
const MAP_KINDS = ['square', 'round', 'belt'] as const;
// world/grid.ts
interface Grid {
  readonly width: number; readonly height: number; readonly wraps: boolean;
  column(x: number, perTile?: number): number;           // the one name of a column; perTile 2 for half tiles
  key(x: number, y: number): number;                     // y * width + column, or -1 outside
  across(from: number, to: number, perTile?: number): number; // signed, the shorter way
}
function gridOf(map: MapKind): Grid; // 256 x 256, or 384 x 124 that wraps
// WorldMap: `size` goes, `grid: Grid` and `start: Tile` come. `start` is 128, 128 on flat maps.
```

- [ ] Before any change, a test stores hashes of planets, statistics and research after 2,000 ticks for `save-v11`, `save-v8-factory-later`, a round journey and a linked game with Rime. It stays, and holds in every later task. Not the whole state, as task 4 adds to it.
- [ ] Tests for the grid: `across(383, 0) === 1`, `across(0, 383) === -1`, `across(0, 192) === 192`; in half tiles `across(767, 0, 2) === 1`; `key(384, 5) === key(0, 5)`; `key(3, -1) === -1` and `key(3, 124) === -1`; flat grids wrap nothing.
- [ ] `WorldMap.size` and `MAP_SIZE` are removed instead of kept, so that the compiler names every place. Sight and its text take the grid, and migration 6 names the square one. What the compiler does not name: `corruption.ts` (`covers`, `keepsClean`, `affects`, and `stepCorruption`, which matches sources by their exact middle), `cold.ts` (`covers`), `logistics.ts:177` (compares ports), `search.ts` (its middle is now `start`), `guide.ts:712` and `expedition.ts:222` (distance to a generator), `directionTo`.
- [ ] In `src/game`, too: `look.ts:63-76` compares `ahead` with a tile, `Overlay.#plan` finds tiles by a text, and `Ground.tiles()` gives columns below 0, with which `corruptionTiles` and `TileGrid.set` would fail. It must give the names of the columns.
- [ ] `ahead` stays without a grid, as `itemPath.ts:19` and `look.ts:166` use it for a step from 0, 0. Whoever looks up a tile goes through `key`. Every position that is **stored** is a `column`.
- [ ] Tests on an empty belt made by hand, each across the meeting line and again in the middle, with equal results: two poles and a machine, a Demon Engine whose corruption spreads, a Ward, sight, a field of ore with one key, `Search`, the guide's direction, `planBeltLine` from 380 to 4 (9 conveyors, all facing east, all with the picture of a straight one), the tiles of corruption, overlapping buildings refused.
- [ ] A conveyor around the planet into itself, with 200 items, runs 20,000 ticks: all 200 are still there and all move.
- [ ] Commit.

### Task 2: Planets on a belt, and judging a place

**Files:** create `src/world/belt.ts`, `src/world/landing.ts`, `src/data/landing.ts`, `tests/unit/belt.test.ts`, `tests/unit/landing.test.ts`. Modify `src/world/{noise,character,generateWorld}.ts`, `src/data/kinds.ts`.

**Produces:**
```ts
// belt.ts: all that does not depend on the landing
interface BeltPlanet { readonly seed: number; readonly kind: PlanetKind; readonly character: Character; readonly scars: readonly Scar[]; terrainAt(x: number, y: number): Terrain | null; /* and its fields, for landing.ts only */ }
function makePlanet(seed: number, kind: PlanetKind): BeltPlanet; // remembers the last 12
function landOn(planet: BeltPlanet, at: Tile): WorldMap;         // never throws: first ores that do not fit are left out
// landing.ts: the only judge, for the generator, the outline, "Choose for me" and the command
type LandingProblem = 'lava' | 'near_pole' | 'old_corruption' | 'cut_off' | 'no_room'; // in shared/hud.ts
// HowFar and Verdict in shared/planet.ts, as the interface shows them
type HowFar = 'in_sight' | 'near' | 'far' | 'very_far';
type Verdict = { ok: false; reason: LandingProblem } | { ok: true; crystal: HowFar; graves: HowFar; room: 'open' | 'some_lava' | 'tight'; corruption: 'none' | 'near' };
function judge(planet: BeltPlanet, at: Tile): Verdict;
function choosePlace(planet: BeltPlanet): Tile;
// generateWorld(seed, planet, map, kind, at?: Tile): 'belt' needs `at`
```

**Values**
- `at` is the middle of the Engine. Allowed rows are 27 to 96.
- Lava scales 24, 32, 24, 12 and rock scales 12, 8, 24, 8 for plains, seas, highlands, pools. **In a table of their own:** changing `TERRAIN` would change old round maps. `periodicNoise` repeats after 384.
- Within 9 tiles of the belt's edge, lava becomes more likely. The outermost 3 rows are always lava.
- Crystal and graves: 4 or 8 by kind, as in the design, one in each equal part of the ring, at least 16 tiles apart. Old corruption: middles at least 32 apart.
- **All fields cut into lava when the planet is made, and the landing changes no terrain.** A basic field whose middle lies within 48 tiles of `at` only loses its ore. The first four put ore only on tiles without lava, and fit if at least 90% of their tiles are land connected to `at`.
- Up to 32 tries: lava level 0.03 higher after every second, fields and corruption moved in each. The first try that reaches the share is taken (15%, Scarred 10%, of every fourth tile in both directions). If none does, the best one. It never throws.
- A try stops being judged once the share is reached or can no longer be reached.
- Crystal and graves under the Engine, the Core or a first ore are lost (owner, 2026-12-31). A field counts only if at least half of it is left. If fewer than two of a kind count, the reason is `cut_off`.
- How far, to the middle of the field: in sight up to 34 tiles, near to 50, far to 80, then very far. Corruption is near up to 48 tiles from its middle.
- Room, by the share of land within 32 tiles: open from 95%, some lava from 80%, else tight.
- `choosePlace`: no corruption near, not tight, nothing very far, and no crystal and no grave lost under the landing. Of the places that have all of this, the one with the smallest sum of both distances. If none has, it gives up the lost ore first, then room, then clean ground. "Very far" only if a planet had nothing else, which the test of 300 systems rules out.

- [ ] Tests: the same seed and kind give the same planet; terrain is equal before and after landing at ten places; no jump in the noise between columns 383 and 0; every kind holds its fields and scars; the four first ores lie at their distances, one on each side; old corruption is as far away as the design says; two of each deep field can be reached.
- [ ] Test of 300 systems, all six planets each, in four files that run side by side: every share is reached, `choosePlace` finds a place that is not "very far", and each word for the room fits at least 5% of all allowed places. If the last fails, its two limits move.
- [ ] A test with an impossible share still gets a planet.
- [ ] Time for one planet, on average and at worst, goes into `docs/ARCHITECTURE.md`. Aim: 40 ms on average, 200 at worst.
- [ ] `docs/GAME_DESIGN.md`: the belt, the numbers of fields, the words and their limits. Commit.

### Task 3: A planet to spin

**Files:** create `src/game/render/capPass.ts`, `src/game/ballCamera.ts`, `src/game/OrbitView.ts`, `tests/unit/ballCamera.test.ts`. Modify `src/game/render/{projection,groundPass,context}.ts`, `src/game/{ground,planetGround}.ts`, `src/app/main.tsx`; test `tests/unit/projection.test.ts`, `tests/e2e/ball.spec.ts`.

**Produces:**
```ts
// projection.ts: today's Projection becomes FlatView with kind 'flat'
interface BallView { kind: 'ball'; x: number; y: number; altitude: number; tilt: number; width: number; height: number; ratio: number }
// x, y: world pixels under the middle of the screen. altitude: above the ground, in radii. tilt: radians, 0 to 35 degrees.
type Projection = FlatView | BallView;
function toScreen(p: Projection, x: number, y: number): { x: number; y: number } | null; // null behind the horizon
function underPoint(p: Projection, x: number, y: number): { x: number; y: number } | null; // null beside the ball
// context.ts
readonly isSlow: boolean; // the driver is SwiftShader or llvmpipe
// ballCamera.ts
class BallCamera { resize; pan(dx, dy); spin(from: Point, to: Point); zoomBy(factor: number, x: number, y: number); tiltBy(radians: number); goTo(x: number, y: number, altitude?: number); update(ms: number); readonly view: BallView; readonly isAfar: boolean }
// OrbitView.ts: a planet without a game, for the landing screen (`PlanetView` is taken by the simulation)
class OrbitView { constructor(element: HTMLElement, planet: BeltPlanet, look: Look); readonly camera: BallCamera; onPoint: ((tile: Tile | null) => void) | null; onClick: ((tile: Tile) => void) | null; stop(): void }
```

- [ ] Tile to ball: longitude = x / 384 · 2π, latitude = atan(sinh((62 − y) / R)). Tiles stay square. The field of view is 40 degrees, and `altitude` for a zoom is `(screen height / 2 · 2.747) / (zoom · 64 · R)`.
- [ ] Tests: `toScreen` and `underPoint` agree within 0.01 tiles at both ends of the zoom, at 0 and 35 degrees, across the meeting line and at both edges; both give `null` where there is nothing.
- [ ] The ground stays one pass. For each pixel, the ray meets the ball, and the place is reckoned **from the middle of the screen**, or single-precision numbers make the ground tremble close by. `cellsAt` wraps, its neighbour too. The size of the picture is chosen for each pixel, smoothly. Only if that misses the time below, it goes in whole steps where `isSlow`.
- [ ] Caps are a pass of their own: molten rock or ice from a texture that is reckoned once, frayed over the first 3 rows. Behind the ball: air and stars, as in `globe.ts`.
- [ ] From afar one side lies in the night. The change begins at an altitude of 1.5 radii, about 0.25x in a window 1080 pixels high, and is complete once the whole planet is in view.
- [ ] Camera: the ground stays under the pointer while dragging, a spin from afar runs out by itself, and calmer effects stop it at once. They do not change the tilt. The wheel goes without steps from 2x to the whole planet, towards the pointer. Close by, the middle of the view stays within the belt. Tests for each, and for `isAfar` as in call 1.
- [ ] `?planet=<number>` shows that planet in development, like `?benchmark=factory`. It neither loads nor saves.
- [ ] Browser test: it draws, a drag turns it, the wheel comes closer, clicks in space and on a cap do nothing, a lost context comes back, no error in the console.
- [ ] Pictures while it turns slowly, with and without a card: no trembling, no crawling rings where the size changes. Pictures of today's flat maps equal those of slice 1.
- [ ] Speed at 1920 x 1080 without a card, three runs each: ground with caps at most 55 ms, near, tilted and whole. The flat ground is not slower than before.
- [ ] Commit. **The owner is shown this, and the work goes on.**

### Task 4: The landing in the state and in saves

**Files:** modify `src/simulation/{state,simulation,departure}.ts`, `src/saves/saveGame.ts`, `src/app/saveKeeper.ts`, `src/shared/{planet,hud}.ts`, `src/world/system.ts`, `src/ui/planetText.ts`; create `tests/fixtures/save-v12.json`; test `saveGame`, `departure`, `saveKeeper`, `system`.

**Produces:**
```ts
// State: landing: Tile | null   (null on flat maps)
// Ground: at?: Tile             ('belt' needs it)
// Command: { type: 'choose_planet'; planet: number; at?: Tile }   'land' stays what it is: the barge to Rime
function groundIn(system: StarSystem, planet: number, at?: Tile): Ground;
function depart(from: SimulationState, planet: number, at?: Tile): State;
function choiceProblem(state: SimulationState, planet: number, at?: Tile): ChoiceProblem | LandingProblem | null;
```

- [ ] With `at`, a new game or a departure is on a belt. Without it, on a round map as today. Task 10 removes that second way.
- [ ] Migration 11 to 12 adds `landing: null`. Rows of `seen` are checked by the kind of map: 256 of 64 digits, or 124 of 96. A belt is damaged if it has no landing, if that lies outside rows 27 to 96, or if the Engine does not stand there. **`judge` is not asked when a save is opened:** if its rules ever change, old saves must still open. It is asked by the command and for a new game.
- [ ] Four places take everything but `round` for square: `saveKeeper.ts:497` and `:577`, `planetText.ts:67`, `simulation.ts:555`. All must know the belt.
- [ ] To offer a planet again, a belt needs more than its number: `groundOf` reads `landing`, the rules and the whole system from the save, as the kind decides which fields there are, and the system of an older journey cannot be made from its number.
- [ ] Tests: `load(save(state))` on a belt; the same commands give the same hash; a refused place changes nothing; versions 1 to 11 open on their flat maps with the ground they had; a version 11 journey departs onto a belt; a Scarred planet is offered again after its save was lost, with the same ground and landing; a save whose landing `judge` would refuse still opens.
- [ ] `docs/SIMULATION.md`. Commit.

### Task 5: The game can be finished from every kind and place

No drawing. This is the largest risk after the renderer, so it comes before more is built on it.

**Files:** create `tests/unit/obedienceBelt{Ordinary,Rich,Crystal,Burial,Quiet,Scarred}.test.ts`, `tests/unit/worstPlace.ts`; modify `tests/unit/{obedienceKinds,obedientPlayer,explorer}.ts`, and the guide if needed.

- [ ] `worstPlace(planets)`: of all allowed places on 50 planets of a kind, the one whose second-nearest crystal field or grave is furthest away.
- [ ] The player that only follows the guide leaves each of the six kinds, from `choosePlace` and from `worstPlace`, within the limits of `obedienceKinds.ts`.
- [ ] One of these games has its Engine on the meeting line.
- [ ] If the worst place fails because of the guide, the guide is mended. **If it fails because of the distance itself, the rule for allowed places has to change. That is the owner's design, so the work stops there and asks.**
- [ ] Now that the rule stands, hashes of six belt grounds, one of each kind, are stored in a test. A later change to the generator or the judge would move the ground under old saves, and this test says so.
- [ ] Commit.

### Task 6: Buildings, light and dark on the ball

**Files:** modify `src/game/render/{batch,shapes,lightPass}.ts`, `src/game/{WorldView,buildingsView,brushes,overlay,fog,mood,startView,worldSound}.ts`; test `batch`, `shapes`, `lightPass`, `overlay`, `buildingsView`, `fog`.

**Consumes:** `Projection`, `toScreen`, `BallCamera` from task 3; `landing` from task 4.

- [ ] Everything is drawn at the copy of its column nearest to the middle of the view (`grid.across`). What lies behind the horizon or outside the screen is left out before it is packed.
- [ ] Pictures and shapes wider than 2 tiles are cut into pieces of at most 2, or the Engine would float up to 8 pixels off its ground. Circles, rings and outlines keep their lines.
- [ ] The dark repeats in the east and west and is not smeared across the edge of its texture. Light reaches across the meeting line. At night, the Engine, fires and lava glow.
- [ ] Wires, reach, plans and crosses go across the meeting line. `startView` begins at `start`. Haze and flakes stay close to the ground and are left out from afar.
- [ ] Pictures of one factory in the middle and the same one across the meeting line, near, tilted and from afar: equal within the limits of slice 1.
- [ ] Speed with the benchmark factory on a belt, three runs, with and without a card, beside the flat one. The numbers go into `docs/ARCHITECTURE.md`. Without a card, at most 1.6 times the flat one.
- [ ] Commit.

### Task 7: Playing on the ball

**Files:** modify `src/game/{input,tools,camera,WorldView,worldSource}.ts`, `src/app/viewedPlanet.ts`, `src/ui/{Hud,guideText}.ts*`; test `tools`, `camera`, `tests/e2e/ball.spec.ts`.

**Produces:** `interface WorldEye`, which `WorldCamera` and `BallCamera` both fulfil, with `toWorld(x, y): Point | null` and `isAfar`.

- [ ] Middle drag, WASD and arrows, wheel, Page Up and Page Down. Flat maps keep their four zoom levels and have no tilt.
- [ ] From afar tools rest, a left drag spins, a click goes there at 1x. A drag that began close by ends as what it was. The hint line says all of this.
- [ ] Browser tests on a prepared belt save: a conveyor dragged from column 380 to 4 is built and carries an item across; an Extractor is placed while tilted; demolishing across the line; a click beside the ball does nothing; the guide points the short way.
- [ ] Commit.

### Task 8: Choosing the place

**Files:** create `src/ui/Approach.tsx`, `tests/e2e/approach.spec.ts`; modify `src/ui/planetText.ts`, `src/shared/planet.ts` (`Sky`), `src/app/main.tsx`, `src/game/OrbitView.ts`.

**Produces:**
```ts
// Sky, wired in src/app
approach(element: HTMLElement, planet: SystemPlanet): Approaching;
interface Approaching { judge(at: Tile): Verdict; choose(): Tile; mark(at: Tile | null): void; onPoint; onClick; move(dx: number, dy: number): void; stop(): void }
```

- [ ] The screen as in the design: the Engine's outline under the pointer, allowed or with one of the five reasons; the first click marks and tells; "Land here", "Back", "Choose for me"; arrows move the marker, Enter marks, Enter again lands.
- [ ] Ground, lava and old corruption are shown. **Ore is not, and is not sent to the GPU.**
- [ ] Browser tests: the whole way by mouse, the whole way by keyboard, each reason in words, a lost context, no overlap at 1024 x 640 with the largest interface.
- [ ] Until task 10 the screen opens only at `?planet=<number>`, where "Land here" starts a game on the ball. It is not saved. Commit. **The owner is shown this, and the work goes on.**

### Task 9: The end of a planet on the same ball

**Files:** modify `src/game/{farewell,WorldView}.ts`, `src/game/render/{groundPass,capPass}.ts`; test `farewell`, `tests/e2e/departure.spec.ts`.

- [ ] The camera draws back from where the player was, then the ball that was played on breaks up, with buildings, caps and night. The cracks begin at `landing`. Timing, single flash and calmer effects stay as in `farewell.ts`.
- [ ] `globe.ts` and `farView.ts` stay for round maps and Rime.
- [ ] Photographed at five moments, with the Engine at both edges of the belt and on the meeting line. Commit.

### Task 10: New games and departures land on the ball

**Files:** modify `src/world/system.ts`, `src/simulation/departure.ts`, `src/app/{main.tsx,saveKeeper.ts}`, `src/game/planetDiscs.ts`, `src/ui/{StarMap,StarMapScreens,Menu,Departure}.tsx`, `tests/e2e/{playthrough,menu,departure,planets,helpers}.ts`.

- [ ] `at` becomes required in `groundIn`, `depart` and `choose_planet`. A game that begins without a question (`fresh`) lands at `choosePlace`. `?planet` goes.
- [ ] Star map: "Land" becomes "Approach" and opens the screen of task 8, for a new game and after a departure. "Back" returns with the same system. Time stands still until the landing. A system number still gives the same names, kinds and looks as before.
- [ ] The six planets are drawn one in each frame, from the belt. A new number drops those still waiting. For a round planet that is being played, the disc stays the round one. Browser test: 20 numbers typed quickly.
- [ ] Tests find tiles on the screen with `toScreen`, never with numbers of their own.
- [ ] The scripted game with the mouse starts on the star map, chooses a place, lands, builds across the meeting line, and leaves for a second ball. The other prepared parts still pass on their flat maps.
- [ ] Reload on the landing screen after a departure: the choice is still open, and nothing is lost.
- [ ] All checks, with the long playthrough. Commit.

### Task 11: Words, docs and the last look

**Files:** modify `src/ui/{manualText.ts,Manual.tsx,guideText.ts}`, `docs/{GAME_DESIGN,ARCHITECTURE,SIMULATION,ART_DIRECTION,ROADMAP,DECISIONS}.md`, `README.md`.

- [ ] The manual explains choosing a place, moving, tilting and what rests from afar. Its test holds the numbers against `src/data`.
- [ ] Decision 131 is marked as replaced. New decisions: the four calls above, two arrangements for each amount of lava, and no failure without a planet.
- [ ] Everything in `docs/DEFINITION_OF_DONE.md`, and each criterion of the design's slice 2 by name with its proof.
- [ ] A look at the whole game in Chrome, and once in Firefox. What was not tried is said.
- [ ] Final review of the whole slice. The roadmap says that the exit is open until the owner has played. Commit.
