# Simulation

Values for content (recipes, costs, sizes) are in `GAME_DESIGN.md`. This file defines behaviour.

## Tick order

1. Apply queued commands in the order received. If the countdown stood at 0 when the tick began, they are refused, the planet is left, and nothing else happens: see [Leaving a planet](#leaving-a-planet). While paused, only this step runs, once per frame, and the tick counter does not advance.
2. Power: compute supply, demand and satisfaction for each network.
3. Machines: advance crafts, finish into output buffers, start new crafts. Demon Engines eat. The ground and the ore fields are as they were at the start of the tick. Research Labs work before the machines. After them, corruption spreads or recedes.
4. Logistics: move belts, splitters and junctions; hand items to and from machines.
5. Engine: check the stage. What research finished becomes known. Update statistics. Then lower the countdown, if there is one.
6. Increase the tick counter.

Steps 2 to 4 run for one planet after the other, home first. Heaters burn in step 3, before the machines. Barges move after both planets, before step 5.

Within a step, process entities by ascending numeric ID unless stated otherwise. IDs come from a counter in the state and are never reused. Never depend on render order or on object key order, which changes when a save is loaded: read item counts with `itemEntries`.

All quantities are integers. This avoids rounding drift and keeps hashes comparable.

## State

```typescript
type Rotation = 0 | 1 | 2 | 3; // quarter turns clockwise; 0 = output faces east
type ItemCounts = Partial<Record<ItemId, number>>;

interface State {
  tick: number;
  seed: number;              // the maps are generated from this, see ARCHITECTURE.md
  map: 'square' | 'round' | 'belt'; // square only in games from before there were round planets. See The grid
  landing: { x: number; y: number } | null; // the tile around which the Engine landed on a belt. null on flat maps
  look: 'cinder' | 'green';  // what the home planet looks like. Nothing in the simulation depends on it
  nextId: number;            // shared, so no two buildings have the same ID on any planet
  planets: { home: PlanetState; frozen: PlanetState | null }; // null until the landing
  statistics: Statistics;
  technologies: TechnologyId[]; // known, in the order they were found out
  research: { chosen: TechnologyId | null; done: Partial<Record<TechnologyId, number>>; credit: number };
                             // done: sets used for what is begun but not known. credit: sets that need no records
  journey: Journey | null;   // null: linked rules
}

type Statistics = Record<'extracted' | 'crafted' | 'consumed' | 'delivered' | 'lost', ItemCounts>;

interface Journey {
  place: number;             // index into PLACES in src/data/journey.ts
  system: { number: number; planets: { seed; name; kind; look; isGone }[] }; // as it was made, but for isGone
  planet: number;            // index into system.planets: where the journey is
  countdown: number | null;  // ticks until the planet is left; null until that is decided
  arrived: number;           // the tick when this planet was reached
  before: Statistics;        // the statistics at that time, with what was lost on the way
  left: { planet: number; ticks: number; extracted: ItemCounts; delivered: ItemCounts; cargo: ItemCounts } | null;
                             // what the planet before this one gave
}

interface PlanetState {
  buildings: BuildingState[]; // ascending ID; on the first planet, the Engine is ID 1 and the Core ID 2
  corruption: Corruption[];   // oldest first
  seen: string[];             // one text for each row of the map, one bit for each tile: 256 of 64 hexadecimal digits on flat maps, 124 of 96 on a belt
  taken: [field: number, count: number][]; // from each ore field, ascending
}

// x and y are the middle in half tiles, reach is in 1/600 of a tile.
interface Corruption { x: number; y: number; reach: number }

// Every building has these. x and y are the north-west tile of the footprint.
interface Base { id: number; type: string; x: number; y: number; rotation: Rotation }

interface MachineState extends Base {
  enabled: boolean;          // the player's switch; off freezes a craft
  recipeId: string | null;   // null until the first item or the player decides it
  crafting: boolean;         // inputs were taken, craft in progress
  progress: number;          // work done, 1000 = one tick at full power
  input: ItemCounts;
  output: ItemCounts;
  feed?: { items: ItemCounts; left: number }; // Demon Engines only; work left of what was eaten
}

interface ConveyorState extends Base { // rotation = direction of travel
  items: { item: ItemId; pos: number; from: 0 | 1 | 2 }[]; // front first
  nextInput: 0 | 1 | 2;      // merge cursor: rear, left, right
}

interface EngineState extends Base {
  stage: number;             // counted over all planets; equal to `until` once all here are complete
  from: number;              // the stages that it is fed, as indexes
  until: number;             // not included
  delivered: ItemCounts;     // towards the current stage
  totals: ItemCounts;        // ever
}

interface CoreState extends Base { stock: ItemCounts }
interface SplitterState extends Base { item: ItemId | null; nextOutput: 0 | 1 | 2 } // front, left, right
interface JunctionState extends Base { lanes: [Lane, Lane] } // east-west, north-south
type Lane = { item: ItemId; direction: Rotation } | null;
interface StorageState extends Base { items: ItemId[] }      // oldest first
interface GeneratorState extends Base { fuel: ItemCounts; energy: number } // joules left of burning fuel
interface HeaterState extends Base { fuel: ItemCounts; left: number } // ticks left of the piece it burns
interface PadState extends Base {
  partner: number | null;    // the pad on the other planet
  fuel: ItemCounts;          // at home only
  outgoing: ItemId[];        // waiting to leave, oldest first
  incoming: ItemId[];        // arrived, oldest first
  barge: { at: 'home' | 'going' | 'there' | 'returning'; left: number; cargo: ItemId[] } | null; // at home only
}
interface LabState extends Base {
  enabled: boolean;          // the player's switch
  input: ItemCounts;
  work: { technology: TechnologyId; progress: number } | null; // the set it works on. 1000 = one tick at full power
}
interface GateState extends Base {
  built: ItemCounts;         // parts that have arrived
  cargo: ItemCounts;
  kit: ItemCounts;           // the starter kit, during the countdown only
}
// Poles, Blight Beacons (`ward`) and the dead Engine have only the base fields.
```

`from` is the side an item entered by. Only drawing uses it. A conveyor that is turned keeps its ID and items.

The code is in `src/simulation/state.ts`.

Footprint, power draw, recipes and buffer limits belong to the definition, not the state. A status such as `working`, `no_input`, `output_full`, `no_recipe`, `low_power`, `no_power`, `exhausted`, `starving`, `frozen` or `disabled` is **derived**, never stored, so it cannot disagree with the facts.

## Two sets of rules

- A game is **linked** (`journey` is `null`) or a **journey**. A new game takes its rules from `Ground.rules`, linked if it names none. The app starts only journeys; tests and benchmarks start linked games too. Saves from before version 9 are linked.
- In a linked game, one Engine is fed all 15 stages. In a journey, the Engine of each planet is fed the stages of its place, from `from` to before `until`. After its last one, an Engine takes any number of what these stages asked for, and nothing else.
- Buildings, recipes and technologies with a value for `rules` are offered only under these rules. Elsewhere they are refused with `locked`. The Barge Pad, the Heater, Deeper Holds, Banked Embers and the three recipes with Still Iron are for linked games. Deeper Seams, Last Scrapings and Wider Gate are for journeys.
- A building with `leadsOn` is offered only where another place follows. `isBuildingOffered` decides all of this, also for the build bar and the keys.
- Ore runs out in a journey only, see [Ore fields](#ore-fields).
- The picture and the sound of an Engine go through all levels on each planet, by its share of `from` to `until`.

## Progression

- What is open follows from the rules, `engine.stage` and `technologies` (`src/data/progression.ts`) and is never stored.
- The command `research` chooses the technology that all Labs work on. It is refused if the technology is `already_known`, or `locked`: not offered, or the one before it is not known. It uses up `credit` first, which can finish it at once, also while paused.
- Placing a building or choosing a recipe that is not open is refused with the reason `locked`. What already stands keeps working.
- A technology that makes machines faster raises the work per tick to `floor(power * speedPercent / 100)`. One that makes coal last longer raises the energy of a piece at the moment it starts to burn. Deeper Seams counts anew what every field has left, so an exhausted one may hold something again.

## Machines

- A craft starts when the machine is enabled, all inputs are present and the output buffer has room for the whole result. Inputs leave the buffer at the start but count as `consumed` in the statistics only when the craft completes.
- Each tick adds 1000 to `progress`, less under low power and more with a technology. The craft completes at `recipe.ticks * 1000`. The next craft may start in the same step; leftover progress is discarded.
- An input buffer accepts an item only if the recipe uses it, up to two crafts' worth. The output buffer holds up to two crafts' worth, and at least one craft.
- Changing the recipe or demolishing returns all contents, including the inputs of an unfinished craft, to the Core. A furnace switches recipe by itself, but only when it is completely empty.
- Extractors are machines with a recipe that has no inputs.

## Research Labs

- The code is in `src/simulation/research.ts`. What is known and begun belongs to the whole game, the Labs to their planets.
- A Lab accepts an item only if the chosen technology asks for it, up to two of each. After another choice, what it holds stays in it and may wait there. Demolishing returns that and the records of the set in work to the Core.
- A set starts when the Lab is enabled, a technology is chosen, one of each record is there, and the Labs do not already work on all the sets that are left. So no record is used for nothing. The records leave `input` then, count as `present` while it works, and as `consumed` when the set is done.
- A set in work counts for the technology it was begun for, whatever is chosen meanwhile.
- The work per tick is `floor(power * groundPercent / 100)`, and the set is done at `LAB.ticks * 1000`. A Lab draws power only while it works on a set, and none in the cold.
- A technology is known in step 5 of the tick in which its last set was done, and leaves `done`. Then nothing is chosen.
- A conveyor whose first item no Lab asks for waits, but is not a jam: another choice sets it free.
- A save is damaged if a technology is known twice or in a game that does not offer it, if one that cannot be chosen is chosen or begun, or if more sets are done or in work than it takes. One may be known without the one before it: older games bought them in any order.

## The grid

- `Grid` (`src/world/grid.ts`) is the shape of a map. Square and round maps lie in 256 x 256 tiles and end on all sides. A belt has 384 x 124, and column 0 lies beside column 383. Every new game and every departure leads to a belt.
- **A column has one name,** from 0 to 383 on a belt. Every place in the state and in `WorldMap` has it, also the middle of corruption, in half tiles from 0 to 767. `column` gives it.
- What only looks at a tile may count on beyond the first or last column: `ahead`, `footprint`, ports and the area of a pole do. All questions about a tile take such numbers, as they go through `key`, the one number of a tile.
- **Two columns are never subtracted or compared,** except through `across`, which takes the shorter way. Power, corruption, Heaters, sight, ports, conveyor lines, the search and the guide all do so. Rows are ordinary numbers.

## Landing on a belt

- **Every departure leads to a belt,** also from a flat map, and so does every new game of the app. The place is `Ground.at` of a new game and `at` of the command `choose_planet`, which cannot do without. A game that begins without a question lands at `choosePlace`. A linked game cannot begin on a belt. Games that are on a flat map stay there until their next departure, and no save holds a command.
- `judge` (`src/world/landing.ts`) decides about the place, by the rules in [GAME_DESIGN.md](GAME_DESIGN.md#a-belt-around-the-planet). The command is refused with its reason, after what speaks against the planet itself, and nothing changes. A new game is not made.
- The state keeps the place as `landing`, with the one name of its column. The map is made from the number and kind of the planet and from this place.
- **No place is judged when a save is opened,** so the place alone never shuts anyone out. The rules for landing decide the ground too, though: they count as part of the save format, see [Persistence](ARCHITECTURE.md#persistence). A save is damaged if a belt has no `landing` or a flat map has one, if it lies outside the rows in which an Engine can land, if the Engine does not stand there, if the game is linked, if a column of anything stored has another name than its own, or if `seen` does not have the size of the map.

## Ore fields

- Only in a journey. A field is all tiles of one resource that touch by a side. Its key in `taken` is its first tile, the one with the lowest `key` in [the grid](#the-grid). It holds `perTile` items for each tile, by the kind of the planet (`src/data/kinds.ts`).
- A machine extracts from the field below it. What it extracts is booked in `taken` once all machines had their turn, never past what the field holds. So the last ore is shared: every machine that completes a craft in that tick gets its items, and all of them count as `extracted`.
- On a field that was empty at the start of the tick, the work per tick is `ceil(work * emptyPercent / 100)`, with the value that the technologies make of it, after technologies, power and corruption. It is rounded up so that little power is never none. What comes then is extracted like any other item, but `taken` stays.
- The status `exhausted` comes after everything that stops a machine and before `low_power`.
- `Search` leaves out empty fields, unless there is no other place left for the machine.
- The guide counts what was made on this planet only, since `journey.before`. Where ore runs out, it takes a line that stands for slow rather than missing, asks for coal rather than another Generator when one has no fuel, asks for more coal rather than another conveyor when all of them went out, and then for no Demon Engine, as those cost what only a factory with power makes, and has something make stone and iron plates before the last of them is spent. Linked games get the advice they always got.
- `field_low` (below a fifth) and `field_empty` are said of an item only while no machine works a field of it with more than a fifth left. Nothing is said of an item that only the Core takes, such as Stone, while it holds plenty of it. They come after everything that holds the factory up, corruption and what is on its way included. If no such field is left on the planet (`isLast`), they come after everything else and do not speak of a fuller one. If a field is exhausted, a fuller one can be reached and none has room in sight, the step is `explore` instead, unless the Core holds plenty of the item.
- In a journey, `collect` ("more is on its way") gives way if what is missing would take over five minutes at the pace of the last minute, and the guide knows what holds it up: a missing conveyor, power, or the slowest machine and the way to more ore. It never gives way to advice to demolish. While the wait is short enough, `instead` holds what would be said otherwise, so that `SteadyGuide` can tell the two that waver at this limit.
- On a belt, the search for the slowest machine follows first what the machines before it wait for, and then their other inputs. On flat maps it keeps to the order of the recipe.
- A save that took from a field that does not exist, or more than one holds, is damaged.

## Star systems

- `makeSystem` in `src/world/system.ts` makes one from its number: each of the kinds once, with a number and a name of its own. It is stored in the state, so that a later change of the generator does not change a game.
- `systemAround` does it for a planet that a game already has. Migrated saves use it, and games that are started without a system, as in tests.
- The kind of a planet is not stored twice: `generateWorld` takes it, and `WorldMap.kind` and `WorldMap.scars` follow. An ordinary map is what it was before there were kinds; other fields are added to it last, on free ground.
- **Old corruption** is a disc like any other, in `corruption` from the start. Its middle lies where no building can have one, which tells it from that of a Demon Engine. It counts as always working, so it never recedes.

## The Demon Gate

- `place_buildings` refuses it with `needs_corruption` unless every tile of its footprint is corrupted at that moment. What happens to the ground later does not matter to it.
- A building with `single` is refused with `only_one` if one stands on the planet or comes earlier in the same list.
- It takes items on every edge tile. While `built` lacks anything of `GATE.cost`, it accepts only that, into `built`. The item after the last part is cargo, and may arrive in the same tick. It accepts any item into `cargo` until that holds `gateCargo`: `GATE.cargo`, more with a technology.
- A conveyor before a full Gate is `waiting`. One with an item that it does not take while it is being built up is `refused`, but not a jam, because the Gate takes that item once it is built up. Only if a part that the Gate lacks can reach it in no other way than past that item, the guide names it as `blocked` (`gateBlocker` in `src/simulation/logistics.ts`).
- Whether it is built follows from `built` and is not stored. Its parts, cargo and kit count as `present`. Demolishing returns the parts and the cargo to the Core; once it holds the kit, it cannot be demolished.

## Leaving a planet

- The command `overload` is refused with `already_leaving`, `last_place` (also under linked rules), `no_gate` while no Gate is built up, or `cannot_afford` while the Core lacks anything of `STARTER_KIT`. Otherwise it moves the kit from the Core into `kit` of the Gate, where nothing can spend it, and sets `countdown` to `COUNTDOWN_TICKS`.
- The countdown cannot be stopped. The factory goes on, and the Gate takes cargo until the last tick. It cannot be demolished (`not_removable`); everything else can. While paused, the countdown stands still.
- At 0, every other command is refused with `already_leaving`, also while paused. So the planet that is left is the one that was seen, and `depart` of that state gives exactly what the tick gives. Ticks change nothing then, `tick` included: the state waits for the command `choose_planet`, the only one that is not refused so. It is refused itself with `not_leaving` before that, `not_a_planet`, `planet_gone`, or for the [place to land](#landing-on-a-belt) that it names. Otherwise the state becomes `depart(state, planet, at)` (`src/simulation/departure.ts`), which changes nothing of the state it is given. In the app this command is never sent: the loop stops there, and `SaveKeeper.carryOn` opens the same state on a new page (`docs/ARCHITECTURE.md`).
- `depart` adds everything on the planet but the kit and the cargo to `lost`: what the buildings cost and what they hold, with the parts of the Gate and the inputs of unfinished crafts. Fuel and feed that are being burnt or digested were `consumed` already.
- `tick` rises by one. `nextId`, `technologies`, `research` and `statistics` go on. The next planet has a belt, with the Engine at the given place. It has the number, look and kind it has in the system, where the old one is marked `isGone`. It has nothing but its Engine, fed the stages of the next place, and its Core with the kit and the cargo. `journey.before` is a copy of the statistics, and `journey.left` says what the planet just left gave.
- The rates of the last minute begin anew.
- A save is damaged if its Gate holds more than it can, if the kit in it is not `STARTER_KIT` during a countdown and nothing otherwise, if there is a second Gate, or if a countdown has no built Gate, no place to go to or too many ticks. So it is if its planet is not that of its system, or gone.

## Demon Engines

- They are machines that need no power. Besides its buffers, each has a feed: up to two pieces of Refined Essence, and the work it will still do for the piece it ate last.
- Work comes out of that. A piece is eaten, and counts as `consumed`, when a craft goes on and what is left does not cover the tick. It pays for 240 ticks of a Maw or 120 of a Demon Forge at normal speed.
- `starving` means that nothing is left, neither work nor pieces. The command `set_enabled` is refused with `not_switchable`.
- Demolishing returns the pieces that were not eaten.

## Corruption

- An entry in the state is a disc around the middle of a Demon Engine, of a Blight Beacon or, in a journey, of the Engine. A tile is corrupted if its middle lies in a disc.
- Each source has its own limit. That of a Demon Engine or a Blight Beacon follows from the technologies, the Engine's from the stages it completed on this planet (`engineReach` in `src/data/kinds.ts`). The Engine always works, so its entry only grows. What it or old corruption covers stays even if a later version lowers the limit.
- In a tick in which the Demon Engine works, `reach` grows by 2, up to the limit. While it waits for items or room, nothing changes. If it starves or none stands there, or `reach` is above the limit, it falls by 1. At 0 the entry is removed.
- The ground multiplies the work per tick, if all tiles of a machine are corrupted: 150% for an ordinary one or a Research Lab, 125% for a Demon Engine.
- A Blight Beacon works in every tick in which its network has any power, so a small shortage does not make its corruption recede. Else it starves. It always draws its power. In the code and in saves it goes by its old name, `ward`.
- Everything is counted in integers, so it is the same in every browser. The values are in `src/data/corruption.ts`.

## The cold

- On a frozen planet, an ordinary machine works only if its whole footprint lies in the square of one Heater that burns: its own 2 x 2 tiles and 7 more to every side. Two squares that each cover a part do not add up. Otherwise its status is `frozen`: it makes no progress, draws no power and keeps what it holds.
- A Heater burns one coal in 240 ticks, always, and holds two pieces besides. The coal counts as `consumed` when it starts to burn.
- What is warm is derived (`Warmth` in `src/simulation/cold.ts`) and never stored.

## What was in sight

- `seen` only grows. A new map starts with a circle around `WorldMap.start`, on flat maps the middle. Every building placed uncovers a circle around its own middle: its half width and the reach in `src/data/sight.ts`, compared in half tiles, so that all numbers are whole.
- `place_buildings` is refused with `unseen` if any tile of the list was not in sight before the command. This is checked before anything that would tell what lies there.
- The dead Engine on Rime uncovers nothing.
- A save from before version 7 gets the circle of the start and those of all its buildings.
- The guide's step `explore` never says where a deposit is. It names the building nearest to where the way over land leaves the ground in sight, tells how to find that one from the Engine or the Core, and gives one of eight directions from there. Whoever builds that way always comes closer, also around lava. Tests follow it on twelve planets. On a belt, the map knows what can be reached over land from the start (`canReach`), and neither the search nor what is told about other fields counts ore elsewhere. If that is all that is in sight (`cutOff`), the hint says that it lies beyond lava.

## Two planets

- `place_buildings` names the planet, home if it names none. All other commands find it by the ID of the building.
- The command `land` names a pad at home. It is refused with `no_fuel`, `cannot_afford`, `already_landed` or `locked`. It takes the means from the Core at home and creates the second planet in the same tick.
- Pads without a partner are linked after every change, the oldest on each planet first. The barge belongs to the pad at home. A pad that loses its partner is free again.
- The barge burns its fuel when it leaves home. It unloads into `incoming`, up to one load, and loads from `outgoing` in the tick in which it is empty. If its partner is gone when it arrives, it returns with its cargo.
- Its cargo counts as `present`. Demolishing the pad at home returns the cargo there as well, also from a barge in flight.

## Ports

Machines exchange items only through ports, which rotate with the building. At rotation 0, inputs are on the west side and the output is on the east side. Rows count from the north, starting at 0.

| Footprint | Input rows | Output row |
|---|---|---|
| 2 x 2 | 0 | 0 |
| 3 x 3 | 0 and 2 | 1 |
| Soul Forge, 3 x 3 | 0, 1 and 2 | 1 |
| Maw, 5 x 5 | 2 | 2 |
| Demon Forge, 6 x 6 | 0, 3 and 5 | 2 |
| Barge Pad, 4 x 4 | 0 and 3; at home, 3 takes only fuel | 1 |

A building without inputs or outputs omits those ports. The Core, the Engine and the Demon Gate accept items on every edge tile. An item enters a machine when a belt, splitter or junction points into an input port. Two machines placed side by side do not exchange items directly. Machine outputs do feed a splitter or junction beside them.

## Belts

Each belt is one tile with a single lane. Positions are fixed-point:

| Constant | Value |
|---|---|
| Tile length | 256 |
| Minimum spacing | 64 |
| Speed per tick | 16 |

That gives 1.25 tiles per second and **300 items per minute**.

**Order.** Each tick has two passes. First every belt moves, downstream first: each belt after the one it feeds, so that a full line moves as one. Lines are taken by the ascending ID of their last belt. For a closed loop, start at the lowest ID in it. A completely full loop stops.

Then items are handed over: first by splitters and junctions, each after those it feeds, then by belts, then by machines and storages. Nothing moves during this pass, so it is certain who is ready, and the order does not decide who wins a merge.

**Movement.** From front to back, each item moves up to 16 without coming closer than 64 to the item ahead. The front item of a belt may go up to:

- 256 if the next tile is empty or is not a belt
- `min(256, last.pos + 192)`, where `last` is the rear item of the next belt

Items never move backwards.

**Transfer.** An item at 256 waits to leave. It enters the next belt at position 0 if that belt is empty or its rear item is at 64 or more. It enters a machine if the machine accepts it. Otherwise it stays, and the line backs up behind it. That is backpressure; nothing is dropped.

**Merging.** A belt accepts items from its rear and both sides, always at position 0. The sides take turns from `nextInput`: an item enters only if no side whose turn comes earlier has one ready. The cursor then moves past it, so saturated inputs share evenly.

**Mixed belts** are allowed. A front item that the machine does not accept blocks the belt. That is the player's problem to solve, and the inspector must show the reason.

**Splitter** (1 x 1): one input at the rear, up to three outputs, a one-item buffer. Outputs take turns; one that is blocked or does not take the item is skipped.

**Junction** (1 x 1): two straight paths cross without mixing, each with a one-item buffer. Belts may use a path in either direction.

A splitter or junction releases its item before the belt feeding it is processed, so it does not reduce throughput.

## Power

- There are two kinds of power, normal and infernal. Each has its own generators, poles and networks, which never mix. A building may stand in reach of both kinds of pole.
- A recipe may say how much of which kind it needs; otherwise the building does. Demand therefore follows the recipe the machine has now.
- A generator takes only its own fuels: coal or Refined Essence.

- Poles connect to poles within range and serve buildings inside their area. Each connected group is an independent network.
- Energy is counted in joules per tick: 1 kW = 50 J per tick.
- A machine demands power only while crafting.
- `satisfaction = min(1000, floor(1000 * supply / demand))`, or 1000 when demand is zero and there is any supply. Powered machines add `satisfaction` to `progress` instead of 1000, so shortages slow the factory evenly.
- A generator holds two pieces of fuel besides the one it burns.
- Generators share the load by ascending ID and burn fuel only for energy delivered. Unused energy in a piece of fuel stays in the generator's state.
- A machine that needs power and has no network makes no progress.

## Required tests

- Extraction, each recipe, missing input, full output
- Ore fields: taking, sharing the last ore, an empty field, demolishing, saving in between, and linked games that never run out
- Rotation of footprints and ports; placement rejection reasons
- Belt throughput of 300 per minute over a long line, backpressure and release, even merging and splitting
- Item accounting: `extracted + crafted + starting stock = consumed + delivered + lost + spent on standing buildings + present`, where `present` includes the Core's stock and the inputs of unfinished crafts. Fuel counts as `consumed` when a generator converts it to stored energy
- The Demon Gate: where it can stand, that there is only one, building it up, cargo to the last item, demolishing, and saving in between
- Landing on a belt: the refusals, playing and saving across the meeting line, departures onto one, and each kind of damage
- Leaving: the refusals, the kit and the last cargo, what is lost, the next planet, commands that come too late, and saving at any moment of the countdown
- Demon Engines: eating, starving, and that nothing is lost. Corruption: spreading, staying, receding, Blight Beacons with and without power, and saving in between
- The landing and its refusals; barges with and without fuel, room, cargo and partner; the cold with and without Heaters; and that two planets lose nothing and save in between
- Power shortage slows machines in proportion; separate networks stay separate
- Determinism: two runs of 10,000 ticks with the same commands have equal hashes, whether ticks are run one at a time or in batches
- Save at tick N, load, continue to tick M: equal to a run that never stopped
