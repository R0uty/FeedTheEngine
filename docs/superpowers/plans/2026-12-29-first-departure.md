# The First Departure Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new game strips Cinder, builds a Demon Gate, blows the planet up and goes on at stage 7 on a second planet.

**Architecture:** A game follows one of two sets of rules, `linked` (saves from before) or `journey` (new games). In a journey `planets.home` always holds the one planet in play, and leaving replaces it. The stage counter runs on over all planets; each Engine only knows from which stage to which it is fed. After a departure the page starts again from the new state, so the renderer never has to swap a planet.

**Tech Stack:** As in `AGENTS.md`. Nothing new.

**Spec:** `docs/superpowers/specs/2026-12-29-planet-journey-design.md`, slice 1.

## Global Constraints

- All rules in `AGENTS.md`, above all: no Phaser, React or DOM in `src/simulation`, `src/world`, `src/data`; no `Math.random` or clock there; state is plain JSON; no code branches on a resource ID; no fake functionality.
- 20 ticks are one second. Everything is counted in integers.
- Field: 100 items per tile. Empty field: a tenth of the speed, without end.
- The Engine's corruption: 10 tiles once its first stage is complete, 3 more for each further one, 25 after six.
- Demon Gate: 6 x 6, one per planet, only where all of its ground is corrupted. Built up with 200 steel, 100 resonator, 200 relay. Then up to 1,000 items of cargo.
- Starter kit: 500 iron plate, 200 copper plate, 200 steel, 100 cog, 50 relay, 50 stone.
- Countdown: 60 seconds of game time. It cannot be stopped.
- Journey: planet 1 is stages 1 to 6, planet 2 is stages 7 to 12.
- Not offered in a journey: Barge Pad, Heater, Deeper Holds, Banked Embers. Not offered in linked games: Demon Gate.
- Saves from before play on unchanged.
- Text in the voice of `docs/LORE.md`: short, cold, official.
- Each task updates the canonical docs it changes, in the same commit.
- Work on a branch `planet-journey`. Commit after each task. Push and merge only when the owner asks.
- Never run the unit suite and the browser suite at the same time: together they overload the computer and time out.

## Review Focus

1. **Corruption before Wards are open.** `Chain.ward()` asks for a Fettered Core, and `#make` throws when no open recipe makes one. Expected: no advice about Wards. Test in Task 3.
2. **The player spends the starter kit during the countdown.** Expected: the kit left the Core when the countdown began, so it arrives whole. Test in Task 5.
3. **Several drills finish on the last ore of a field in one tick.** Expected: `taken` never passes what the field holds, and no item is lost. Test in Task 2.
4. **The game is saved, closed and opened during the countdown,** also at 0. Expected: it goes on to the same state. Test in Task 5.
5. **A tab that cannot save** (a second tab, or no storage) reaches the end of the countdown. Expected: it lands on the next planet all the same. Test in Task 8.

## Files

| File | Responsibility |
|---|---|
| `src/shared/journey.ts` (new) | `RuleSet` |
| `src/data/journey.ts` (new) | Stages of each planet, kit, Gate, field and countdown values, planet names |
| `src/world/fields.ts` (new) | Which tiles make up a field |
| `src/simulation/fields.ts` (new) | What is left in the fields |
| `src/simulation/gate.ts` (new) | What the Gate takes and when it is ready |
| `src/simulation/departure.ts` (new) | From one planet to the state on the next |
| `src/game/farewell.ts` (new) | Timing of the picture of the end |
| `src/ui/Departure.tsx` (new) | Overload question, countdown, summary |
| `src/simulation/{state,simulation,planet,engine,corruption,guide,search,logistics,contents,inspect}.ts` | Take the above into account |
| `src/saves/saveGame.ts` | Version 9 |

---

### Task 1: Two sets of rules, and an Engine that knows its stages

**Files:**
- Create: `src/shared/journey.ts`, `src/data/journey.ts`
- Modify: `src/simulation/state.ts`, `engine.ts`, `simulation.ts`, `guide.ts`; `src/data/progression.ts`, `buildings.ts`, `technologies.ts`; `src/shared/planet.ts` (`Ground`); `src/shared/hud.ts` (`EngineProgress`); `src/saves/saveGame.ts`; `src/game/look.ts:158`, `src/game/WorldScene.ts:658`; `src/ui/EngineStatus.tsx`, `InsightPanel.tsx`, `Saves.tsx`, `useProgress.ts`; `src/app/gameLoop.ts`, `saveKeeper.ts`; `src/shared/savesModel.ts`
- Test: `tests/unit/journey.test.ts`, `tests/unit/saveGame.test.ts`

**Interfaces, produced:**

```ts
// src/shared/journey.ts
export const RULE_SETS = ['linked', 'journey'] as const;
export type RuleSet = (typeof RULE_SETS)[number];

// src/data/journey.ts
export interface Place { readonly name: string; readonly from: number; readonly until: number }
export const PLACES: readonly Place[]; // Cinder 0 to 6, Barrow 6 to 12
export const STARTER_KIT: Readonly<ItemCounts>;
export const GATE: { readonly cost: Readonly<ItemCounts>; readonly cargo: 1000 };
export const FIELD: { readonly perTile: 100; readonly emptyPercent: 10 };
export const COUNTDOWN_TICKS = 1200;
export const engineReach = (completedHere: number): number; // tiles; 0 for 0

// src/simulation/state.ts
interface EngineState { /* as before */ from: number; until: number } // stage indexes, `until` not included
interface PlanetState { /* as before */ taken: [field: number, count: number][] } // ascending field
interface Statistics { /* as before */ lost: ItemCounts }
interface Journey {
  place: number;            // index into PLACES
  countdown: number | null; // ticks
  arrived: number;          // the tick when this planet was reached
  before: Statistics;       // the statistics at that time
  left: Farewell | null;    // what the planet before this one gave, for the summary
}
interface Farewell { ticks: number; extracted: ItemCounts; delivered: ItemCounts; cargo: ItemCounts }
interface State { /* as before */ journey: Journey | null } // null: linked rules

// src/simulation/engine.ts
export const currentStage = (engine: Readonly<EngineState>): EngineStage | undefined; // undefined from `until` on
export const completedHere = (engine: Readonly<EngineState>): number; // stage - from

// src/data/progression.ts
interface Progress { /* as before */ readonly place: number | null } // null: linked rules
export const isOffered = (rules: RuleSet, only: RuleSet | undefined): boolean;
```

`Ground` gets `rules?: RuleSet`; without it the rules are `linked`, so all present tests and benchmarks keep their meaning. Building and technology definitions get an optional `rules: RuleSet`. "Barrow" is a proposed name, changeable in this one place.

- [ ] **Step 1: Keep a save of today, before any code changes.** `tests/fixtures/save-v8.json` stays as it is, but holds only three buildings at stage 1. With the present code, write `save-v8-factory.json` beside it, from the playthrough once both planets work, and `save-v8-factory-later.json`, the same game 2,400 ticks on.
- [ ] **Step 2: Write the failing tests** in `tests/unit/journey.test.ts`:
  - `a new journey starts on Cinder and is fed six stages`: `new Simulation({ seed: 5, map: 'round', rules: 'journey' })` has `journey.place === 0`, Engine `from 0, until 6`.
  - `an Engine that had its last stage takes any number of what it asked for`: Engine at stage 6 takes `relay` without end, and refuses `soul_essence`; ticking leaves `stage` at 6.
  - `a journey does not offer barges and heaters`: `isBuildingOpen('barge_pad', { stage: 12, technologies: [], place: 1 })` is false, with `place: null` true. The command `research` for Deeper Holds gives `{ ok: false, reason: 'locked' }`.
  - `what is offered costs what the stages give`: stages 1 to 12 give 18 Insight, and the technologies offered in a journey cost 18; linked stays 22 and 22.
  - `engineReach`: 0, 10, 13, 25 for 0, 1, 2, 6.
- [ ] **Step 3: Write the failing save tests:** `save-v8-factory.json`, opened and run for 2,400 ticks, equals `save-v8-factory-later.json` but for the new fields; each older fixture opens with `journey: null`, Engine `from 0, until 15`, `taken: []`, `lost: {}`; a journey survives `parseSave(serializeSave(state))`.
- [ ] **Step 4: Run** `npx vitest run tests/unit/journey.test.ts tests/unit/saveGame.test.ts`. Expected: FAIL, `rules` and `journey` unknown.
- [ ] **Step 5: Implement the interfaces.** Replace every `ENGINE_STAGES[engine.stage]` in `engine.ts` and `guide.ts` with `currentStage(engine)`, and the same lookups in `EngineStatus.tsx:13`, `InsightPanel.tsx:12` and `Saves.tsx:26`, so that Cinder never promises stage 7 and planet 2 never names stage 13. `SaveInfo` gets an optional `place` for that, which saves from before lack. A journey says "Stage 3 of 12"; the endless appetite covers the stages `from` to `until`. `EngineProgress` gets `from`, `until` and `place: number | null`, and `useProgress` passes the place on. The Engine's picture is `Math.round((completedHere / (until - from)) * 15)`, and `WorldScene.ts:658` uses the same share. `SAVE_VERSION = 9` with migration 8.
- [ ] **Step 6: Hide what is not offered** in the Insight panel and in `rewardText` of `EngineStatus.tsx`.
- [ ] **Step 7: Run** `npm run typecheck && npm test`. Expected: PASS, old tests unchanged except where they build a `Progress` or `EngineState` by hand.
- [ ] **Step 8: Commit** `Tell the rules of a journey from those of linked planets`.

### Task 2: Fields that run out

**Files:**
- Create: `src/world/fields.ts`, `src/simulation/fields.ts`
- Modify: `src/simulation/planet.ts`, `machines.ts`, `search.ts`, `inspect.ts`; `src/shared/hud.ts`; `src/app/viewedPlanet.ts`; `src/game/WorldScene.ts`, `tools.ts`; `src/ui/Inspector.tsx`, `src/shared/tools.ts`, and the text beside the pointer
- Test: `tests/unit/fields.test.ts`

**Interfaces:**
- Consumes: `FIELD`, `PlanetState.taken`, `State.journey`
- Produces:

```ts
// src/world/fields.ts: tiles of one resource that touch by a side. The key is the lowest y * size + x.
export interface Field { readonly key: number; readonly item: DepositResource; readonly tiles: number }
export class FieldMap { constructor(world: WorldMap); at(x: number, y: number): Field | null; readonly all: readonly Field[] }

// src/simulation/fields.ts
export interface FieldLevel { item: ItemId; left: number; holds: number }
export class Fields {
  constructor(map: FieldMap, taken: PlanetState['taken']);
  level(x: number, y: number): FieldLevel | null;
  isEmpty(x: number, y: number): boolean;
  take(x: number, y: number, count: number): void; // never past what it holds
  readonly revision: number;                       // rises when a field becomes empty
}
// Planet.fields: Fields | null, null under linked rules
```

`MachineStatus` gets `'exhausted'`. The machine inspection gets `field: FieldLevel | null`.

- [ ] **Step 1: Write the failing tests:**
  - `tiles that touch are one field, and every deposit tile is in one`: over planets 1 to 5, the tiles of all fields add up to the number of deposit tiles.
  - `an extractor takes from its field`: after one craft, `left` is `holds - 1`.
  - `a field that is empty gives a tenth`: 40 ticks per ore before, 400 after, and `taken` stays at `holds`.
  - `the last ore is shared without loss`: six Extractors on a field with 3 left, run 40 ticks; `taken` equals `holds`, and `expectAccountsToBalance` holds.
  - `demolishing brings nothing back`: remove and place an Extractor; `left` is unchanged.
  - `linked games never run out`: `fields` is `null`, and speed stays the same after 5,000 ore.
  - `the search prefers a field with something left`: with the nearest iron field empty, `search('iron_ore', 'extractor')` answers with another one.
- [ ] **Step 2: Run** `npx vitest run tests/unit/fields.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** `FieldMap` is a flood fill, cached per `WorldMap` in a `WeakMap`. In `Planet.step`, a machine whose recipe has no inputs works at `emptyPercent` if its field was empty at the start of the tick; `stepMachine` returns what it extracted, and `take` books it. `Search` treats an empty field as having no room unless no other is left. A change of `revision` drops the cached search.
- [ ] **Step 4: Show it.** Inspector row "Field: 1,240 of 3,600", status text "Field exhausted: it still gives a tenth". The pointer shows the same numbers over a deposit that was seen. Tiles of an empty field are tinted `0x6a6460` on the deposits layer.
- [ ] **Step 5: Run** `npm run typecheck && npm test`. Expected: PASS.
- [ ] **Step 6: Update** `GAME_DESIGN.md` ("Deposits never run out" is now true of linked games only) and `SIMULATION.md`. **Commit** `Let ore fields run out in a journey`.

### Task 3: The Engine corrupts its planet

**Files:**
- Modify: `src/simulation/corruption.ts`, `planet.ts`, `guide.ts`
- Test: `tests/unit/journey.test.ts`

**Interfaces:**
- Consumes: `engineReach`, `completedHere`
- Produces: `stepCorruption(corruption, sources: readonly { at: Located; doing: Doing; tiles: number }[])`, in place of its third parameter

- [ ] **Step 1: Write the failing tests:**
  - `the Engine corrupts more with every stage`: at stage 1, after 10 x 300 ticks the reach is 10 tiles, and stays; at stage 6 it grows to 25.
  - `it never recedes`, also with Containment Order known.
  - `there is none before the first stage, nor under linked rules`.
  - `the guide does not ask for a Ward that is not open` (Review Focus 1): a journey at stage 4 with a crafting Extractor on corrupted ground; `simulation.guide` does not throw, and its kind is not `ward`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/journey.test.ts`. Expected: the new ones FAIL.
- [ ] **Step 3: Implement.** The Engine is a source that does `working` below its reach and `waiting` at it. Demon Engines keep `corruptionReach(progress)`. `Chain.ward()` returns `null` unless `isBuildingOpen('ward', progress)`.
- [ ] **Step 4: Run** `npm test`. Expected: PASS, `demons.test.ts` unchanged in meaning.
- [ ] **Step 5: Update** `GAME_DESIGN.md` and `SIMULATION.md`. **Commit** `Let the Engine corrupt its planet`.

### Task 4: The Demon Gate

**Files:**
- Create: `src/simulation/gate.ts`
- Modify: `src/shared/building.ts` (`BUILDABLE_TYPES`, key `L`, `PlacementProblem`), `src/data/buildings.ts`, `src/data/engine.ts` (stage 6 opens it), `src/simulation/{state,planet,logistics,contents,inspect}.ts`, `src/world/placement.ts`, `src/saves/saveGame.ts`, `src/ui/{BuildBar,Inspector,manualText}.ts*`, `src/game/look.ts`, `tools/art/sprites.ts`, `docs/ASTRA_PROMPTS.md`
- Test: `tests/unit/gate.test.ts`, `tests/unit/ground.test.ts` (names of pictures)

**Interfaces, produced:**

```ts
interface GateState extends Base<'gate'> { built: ItemCounts; cargo: ItemCounts; kit: ItemCounts } // kit: empty until the countdown
export const gateRoomFor = (gate: Readonly<GateState>, item: ItemId): number;
export function feedGate(gate: GateState, item: ItemId): boolean;
export const isGateBuilt = (gate: Readonly<GateState>): boolean;
// Access gets isCorrupted(x, y): boolean and has(type: BuildableType): boolean
// PlacementProblem gets 'needs_corruption' and 'only_one'
// Inspection gets { kind: 'gate'; built: { item; count; needed }[]; cargo: ItemCount[]; count: number; capacity: number }
```

Placing it is free, as its price comes by conveyor. On the last place of `PLACES` it is `locked` (`isBuildingOpen` looks at `Progress.place`) and not in the build bar, since nothing could be left from there in slice 1.

- [ ] **Step 1: Write the failing tests:**
  - `stands only on ground that is all corrupted`: refused with `needs_corruption` when one tile is clean, allowed when none is.
  - `there can only be one`: the second is refused with `only_one`, also twice in one command.
  - `is built up first`: takes 200 steel, 100 resonator, 200 relay from any side, and refuses cog and a 201st steel.
  - `is not offered on the last planet`: `locked` at place 1.
  - `then takes cargo`: 1,000 items of any kinds, and not one more; the conveyor behind it waits.
  - `gives everything back when demolished`: parts and cargo are in the Core, and the accounts balance.
  - `fits on every planet`: for the 60 numbers of `planets.test.ts`, some 6 x 6 place lies wholly within 25 tiles of the centre, off lava, clear of the Engine and the Core.
- [ ] **Step 2: Run** `npx vitest run tests/unit/gate.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** In `logistics.ts` it is a receiver on every side, like the Core. The build bar shows only what is offered. The placement preview tells the two new reasons: "All of its ground has to be corrupted" and "This planet has a Gate".
- [ ] **Step 4: Draw it.** Pictures `gate-still` (not built) and `gate-0` to `gate-7` (built, breathing), 384 wide, from solid shapes in `tools/art/sprites.ts`: a ring of black iron with horns and chains, a dark red middle once built, no face. `npm run art gate`. Add its prompt to `ASTRA_PROMPTS.md`, two pictures, dark and lit.
- [ ] **Step 5: Run** `npm run typecheck && npm run lint && npm test`. Expected: PASS.
- [ ] **Step 6: Update** `GAME_DESIGN.md`, `SIMULATION.md`, `ART_DIRECTION.md`. **Commit** `Add the Demon Gate`.

### Task 5: Overload, explosion and landing

**Files:**
- Create: `src/simulation/departure.ts`
- Modify: `src/simulation/simulation.ts`, `rates.ts`, `inspect.ts`; `src/shared/hud.ts`; `tests/unit/factory.ts` (`expectAccountsToBalance` counts `lost`, the Gate and its kit)
- Test: `tests/unit/departure.test.ts`

**Interfaces, produced:**

```ts
// Command gets { type: 'overload' }; CommandResult reasons get 'no_gate' and 'already_leaving'
export type DepartureProblem = 'no_gate' | 'cannot_afford' | 'already_leaving' | 'last_place';
export function nextNumber(seed: number): number; // 1 to 999,999, by `hash`, never the same as `seed`
export function depart(state: State): State;       // pure
// Simulation: readonly departure: { problem: DepartureProblem | null; countdown: number | null };
//             readonly isLeaving: boolean  (countdown === 0: the next tick leaves)
```

**Rules:** `overload` moves `STARTER_KIT` from the Core into `gate.kit` and sets `countdown` to 1200. Each tick lowers it after step 5. A tick that begins at 0 does nothing but leave. While it runs, the Gate cannot be demolished (`not_removable`). `depart` goes on from `tick + 1`, keeps `nextId`, `technologies` and `statistics`, sets `map` to `round`, fills `journey` (`arrived`, `before` and `left` anew, `countdown: null`), adds everything on the planet except kit and cargo to `lost`, sets `seed` to `nextNumber(seed)` and `look` to match, and stands a new Engine (`from` and `until` of the next place, `stage: from`) and Core (kit and cargo) on it.

- [ ] **Step 1: Write the failing tests:**
  - `is refused without a built Gate, without the kit, twice, and on the last place`.
  - `the kit is safe` (Review Focus 2): spend the whole Core during the countdown; the new Core still holds the kit and the cargo.
  - `the Gate takes cargo until the end`: an item that arrives in the last tick comes along.
  - `what the planet gave`: `journey.left` holds ore, deliveries, ticks and cargo of Cinder alone.
  - `the next planet`: a round one, stage 6, Engine `from 6, until 12`, no corruption, `taken: []`, only the start in sight, technologies kept, everything opened before still open except the Gate.
  - `is the same for the same game`: two runs give equal hashes; `nextNumber` stays within 1 to 999,999 for 10,000 seeds.
  - `nothing vanishes unseen`: `expectAccountsToBalance` before, during and after.
  - `can be saved at every moment` (Review Focus 4): at countdown 1200, 600, 1 and 0, save, load and run both 1,300 ticks; hashes are equal.
  - `pausing stops the countdown`: `applyCommands` alone leaves it.
- [ ] **Step 2: Run** `npx vitest run tests/unit/departure.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `Simulation` builds its planets in one private method `#settle(state)`, used by the constructor and after `depart`; the rate meter starts anew.
- [ ] **Step 4: Run** `npm run typecheck && npm test`. Expected: PASS.
- [ ] **Step 5: Update** `SIMULATION.md` (tick order, state, accounting) and `ARCHITECTURE.md`. **Commit** `Leave a planet through the Gate`.

### Task 6: Advice for a journey, and proof that nobody gets stuck

**Files:**
- Modify: `src/simulation/guide.ts`, `src/shared/guide.ts`, `src/ui/guideText.ts`, `tests/unit/obedientPlayer.ts`
- Test: `tests/unit/journeyGuide.test.ts`, `tests/unit/obedienceJourney.test.ts`, `tests/unit/obedienceEmpty.test.ts`

**Interfaces, produced:** guide steps `{ kind: 'field_low'; item; left; holds }`, `{ kind: 'field_empty'; item }`, `{ kind: 'gate' }`, `{ kind: 'build_up'; item; have; needed }`, `{ kind: 'load'; count; capacity }`, `{ kind: 'overload' }`, `{ kind: 'leaving' }`. `Purpose` gets `'departure'`.

- [ ] **Step 1: Write the failing tests:**
  - `on planet 2 it starts from nothing made`: right after a landing, with 5,000 iron plates in the lifetime statistics, the first step concerns a building, not `feeding`. `made()` counts from `journey.before`.
  - One test for each new step, from a state that calls for it. Order after stage 6: `gate`, `build_up` (through `Chain.make` and `lead`), then the kit (`afford(STARTER_KIT, 'departure')`), then `load` while there is room and research is not possible, and `overload` is named in the same line as `load`, since leaving with less is allowed.
  - `field_low` shows below a fifth and `field_empty` at 0, only for a field that is being worked, and only until a machine works another field of that item that has more than a fifth left.
  - `an empty field calls for another machine`: a stage waits for iron, and the only Extractor works an empty field. The guide advises one more, on a field with ore left if there is one. `Chain.slowest` has to count `emptyPercent`, or it takes the Extractor for idle and says nothing.
  - `whoever obeys leaves Cinder and completes stage 7 on planet 2`: `ObedientPlayer` with `{ seed: 5, map: 'round', rules: 'journey' }`.
  - `also with every field empty from the start` (no dead end): the same up to the landing, `taken` filled for all fields, and the starting stock alone.
- [ ] **Step 2: Run** the three files. Expected: FAIL.
- [ ] **Step 3: Implement** guide, words and what the obedient player does for each step. It builds up and loads the Gate as it feeds the Engine now.
- [ ] **Step 4: Run** them again, then `npm test`. Expected: PASS. If one file takes longer than a minute, split it by planet, as the other obedience tests are.
- [ ] **Step 5: Commit** `Guide the player through a departure`.

### Task 7: What the player sees and does

**Files:**
- Create: `src/ui/Departure.tsx`
- Modify: `src/shared/hud.ts`, `src/shared/tools.ts`, `src/app/gameLoop.ts`, `src/game/tools.ts`, `src/ui/{Inspector,Hud,Saves,manualText,Manual,planetText}.ts*`
- Test: `tests/unit/manual.test.ts`, `tests/unit/tools.test.ts`

**Interfaces:**
- Consumes: `Simulation.departure`, `GATE`, `STARTER_KIT`, `PLACES`
- Produces: `HudModel.journey: { place: number; name: string; countdown: number | null; problem: DepartureProblem | null; cargo: ItemCount[] } | null`; `ToolControls.overload(): void`; manual functions take `rules: RuleSet`, `'journey'` in the menu

- [ ] **Step 1: Write the failing tests:** every building **offered** in a rule set has a manual page, and no other has; the journey manual has no word of barges; `tools.overload()` sends the command.
- [ ] **Step 2: Run** `npx vitest run tests/unit/manual.test.ts tests/unit/tools.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** The Engine's inspector offers **Overload the Engine** once a Gate is built, with the reason when it is refused. The question (`Confirm`, as in `Saves.tsx`) reads: "The planet will not remain. {n} items in the Gate and the starter kit come along. All else is written off." The Gate's inspector shows parts, then cargo, and says: "Cargo arrives in the Core. It pays for construction." During the countdown the top bar shows "Overload in 0:42". The planet's name comes from `PLACES`; the switch to Rime does not appear in a journey.
- [ ] **Step 4: Run** `npm run typecheck && npm run lint && npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `Show the Gate, the overload and the countdown`.

### Task 8: The end of a planet, and the start of the next

**Files:**
- Create: `src/game/farewell.ts`
- Modify: `src/app/{gameLoop,main,saveKeeper}.ts*`, `src/shared/{savesModel,menu}.ts`, `src/game/{WorldScene,farView,globe,synth,sound}.ts`, `src/ui/{Departure,Saves}.tsx`
- Test: `tests/unit/gameLoop.test.ts`, `tests/unit/saveKeeper.test.ts`, `tests/unit/farewell.test.ts`, `tests/e2e/departure.spec.ts`

**Interfaces, produced:**

```ts
export const FAREWELL_MS = 9000; // 4000 with calmer effects
export function farewellAt(ms: number, calm: boolean): { zoom: number; crack: number; flash: number; shake: number }; // each 0 to 1; flash and shake 0 if calm
// GameLoop gets onLeaving: () => void, called once when simulation.isLeaving; no tick runs after that
// SaveKeeper: saveBeforeLeaving(): Promise<void> into slot 'departure'; carryOn(): Promise<void>
// Choice gets { kind: 'carry_on'; text: string; game: string | undefined }
```

**How it goes on:** the loop stops at `isLeaving`. The scene plays the farewell on the globe with the old planet still there. `carryOn` first marks this game as left, so that no autosave writes the old planet over it. It then works out `depart(simulation.state)` without ticking the live simulation, as the scene would draw the new buildings on the old ground. The new state is saved if it can be, and put into `history.state` as text, which works without any storage. The page starts again, opens that text and clears it. The game keeps its ID.

- [ ] **Step 1: Write the failing unit tests:** `farewellAt` starts at 0 and ends with `crack` 1; calm has neither flash nor shake; the loop calls `onLeaving` once and ticks no further; `saveBeforeLeaving` writes `departure` and leaves the three manual slots alone; `carryOn` works with `store: null` (Review Focus 5).
- [ ] **Step 2: Run** the three files. Expected: FAIL.
- [ ] **Step 3: Implement.** The globe's shader gets a uniform for cracks of light that widen until the ball falls into dark. One new shot `rupture` in `synth.ts`. The overload is sent only after `saveBeforeLeaving` is done or impossible. The slot is listed as "Before the departure".
- [ ] **Step 4: Show the summary** on the new planet, once: ore taken, items delivered, time, items brought. It reads `journey.left`, and shows only when the page was started by `carry_on`, not when a save is loaded.
- [ ] **Step 5: New games are journeys:** `fresh` and the menu's new game pass `rules: 'journey'`. Browser tests that need the old rules open a saved game.
- [ ] **Step 6: Write the browser tests** in `departure.spec.ts`, from a prepared save with a built Gate: overload, confirm, wait for the countdown at 4x, see the second planet by name with the cargo in the stock bar; load "Before the departure" and find Cinder; the same with IndexedDB blocked; no console errors.
- [ ] **Step 7: Run** `npm run typecheck && npm run lint && npm test`, **then, alone,** `npm run test:e2e`. Expected: PASS.
- [ ] **Step 8: Commit** `Blow the planet up and land on the next`.

### Task 9: A whole first planet with the mouse

**Files:**
- Modify: `tests/playthrough.ts`, `tests/play.ts`, `tests/unit/playthrough.test.ts`, `tests/e2e/playthrough.spec.ts`

- [ ] **Step 1: Write the chapters** `JOURNEY` on seed 1, square, with `rules: 'journey'`: stages 1 to 6 as far as the present chapters fit, new fields when the first ones run low, the Gate, cargo, the overload, and on planet 2 enough to complete stage 7.
- [ ] **Step 2: Write the test** `a player strips Cinder, leaves and completes stage 7`: the accounts balance, a save made on planet 2 plays on in the same way, and the log prints when each field ran low and how long each stage took.
- [ ] **Step 3: Run** `npx vitest run tests/unit/playthrough.test.ts`. Expected: PASS for both playthroughs.
- [ ] **Step 4: Judge the numbers** from the log. As a first guess, the first iron field should run low between stages 3 and 5, and Cinder should take 60 to 100 minutes. If not, change values in `src/data/journey.ts` and `GAME_DESIGN.md` together, and say so in the report.
- [ ] **Step 5: Run** `npm run test:playthrough` alone, in the background, for both. **Commit** `Play a whole departure with the mouse`.

### Task 10: Finish

- [ ] **Step 1: Docs:** `ROADMAP.md` gets the milestone with its criteria and state; `LORE.md` the Gate and the second planet; `GAME_DESIGN.md` the journey as the game, and linked planets as the rules of older saves; `DECISIONS.md` one entry per choice, naming those that are replaced (19, 109, the dead-end invariant); `README.md` if a command changed. Mark slice 1 as built in the spec.
- [ ] **Step 2: Look at it** in a build outside the repository: a Cinder with an empty field, corruption around the Engine, the Gate unbuilt and built, the countdown, the farewell with and without calmer effects, planet 2, an old save. Take pictures for the owner.
- [ ] **Step 3: Measure** frame time and tick time of the benchmark factory, before and after.
- [ ] **Step 4: Run** everything in `DEFINITION_OF_DONE.md`, unit and browser suites one after the other.
- [ ] **Step 5: Commit** `Record the first departure`. Report what was seen, what was tested and what was not. **Slice 2 waits until the owner has played.**
