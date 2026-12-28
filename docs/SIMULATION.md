# Simulation

Values for content (recipes, costs, sizes) are in `GAME_DESIGN.md`. This file defines behaviour.

## Tick order

1. Apply queued commands in the order received. While paused, only this step runs, once per frame, and the tick counter does not advance.
2. Power: compute supply, demand and satisfaction for each network.
3. Machines: advance crafts, finish into output buffers, start new crafts.
4. Logistics: move belts, splitters and junctions; hand items to and from machines.
5. Engine: check the stage. Update statistics.
6. Increase the tick counter.

Within a step, process entities by ascending numeric ID unless stated otherwise. IDs come from a counter in the state and are never reused. Never depend on render order or on object key order, which changes when a save is loaded: read item counts with `itemEntries`.

All quantities are integers. This avoids rounding drift and keeps hashes comparable.

## State

```typescript
type Rotation = 0 | 1 | 2 | 3; // quarter turns clockwise; 0 = output faces east
type ItemCounts = Partial<Record<ItemId, number>>;

interface State {
  tick: number;
  seed: number;              // the map is generated from this, see ARCHITECTURE.md
  nextId: number;
  buildings: BuildingState[]; // ascending ID; the Engine is ID 1, the Core ID 2
  statistics: Record<'extracted' | 'crafted' | 'consumed' | 'delivered', ItemCounts>;
  technologies: TechnologyId[]; // bought with Insight, in that order
}

// Every building has these. x and y are the north-west tile of the footprint.
interface Base { id: number; type: string; x: number; y: number; rotation: Rotation }

interface MachineState extends Base {
  enabled: boolean;          // the player's switch; off freezes a craft
  recipeId: string | null;   // null until the first item or the player decides it
  crafting: boolean;         // inputs were taken, craft in progress
  progress: number;          // work done, 1000 = one tick at full power
  input: ItemCounts;
  output: ItemCounts;
}

interface ConveyorState extends Base { // rotation = direction of travel
  items: { item: ItemId; pos: number; from: 0 | 1 | 2 }[]; // front first
  nextInput: 0 | 1 | 2;      // merge cursor: rear, left, right
}

interface EngineState extends Base {
  stage: number;             // equal to the number of stages once all are complete
  delivered: ItemCounts;     // towards the current stage
  totals: ItemCounts;        // ever
}

interface CoreState extends Base { stock: ItemCounts }
interface SplitterState extends Base { item: ItemId | null; nextOutput: 0 | 1 | 2 } // front, left, right
interface JunctionState extends Base { lanes: [Lane, Lane] } // east-west, north-south
type Lane = { item: ItemId; direction: Rotation } | null;
interface StorageState extends Base { items: ItemId[] }      // oldest first
interface GeneratorState extends Base { fuel: ItemCounts; energy: number } // joules left of burning fuel
// A power pole has only the base fields.
```

`from` is the side an item entered by. Only drawing uses it. A conveyor that is turned keeps its ID and items.

The code is in `src/simulation/state.ts`.

Footprint, power draw, recipes and buffer limits belong to the definition, not the state. A status such as `working`, `no_input`, `output_full`, `no_recipe`, `low_power`, `no_power` or `disabled` is **derived**, never stored, so it cannot disagree with the facts.

## Progression

- What is open follows from `engine.stage` and `technologies` (`src/data/progression.ts`) and is never stored. The same goes for Insight: what the completed stages gave, less what the technologies cost.
- The command `research` buys a technology. It is refused if the technology is known or the Insight does not suffice.
- Placing a building or choosing a recipe that is not open is refused with the reason `locked`. What already stands keeps working.
- A technology that makes machines faster raises the work per tick to `floor(power * speedPercent / 100)`. One that makes coal last longer raises the energy of a piece at the moment it starts to burn.

## Machines

- A craft starts when the machine is enabled, all inputs are present and the output buffer has room for the whole result. Inputs leave the buffer at the start but count as `consumed` in the statistics only when the craft completes.
- Each tick adds 1000 to `progress`, less under low power and more with a technology. The craft completes at `recipe.ticks * 1000`. The next craft may start in the same step; leftover progress is discarded.
- An input buffer accepts an item only if the recipe uses it, up to two crafts' worth. The output buffer holds up to two crafts' worth, and at least one craft.
- Changing the recipe or demolishing returns all contents, including the inputs of an unfinished craft, to the Core. A furnace switches recipe by itself, but only when it is completely empty.
- Extractors are machines with a recipe that has no inputs.

## Ports

Machines exchange items only through ports, which rotate with the building. At rotation 0, inputs are on the west side and the output is on the east side. Rows count from the north, starting at 0.

| Footprint | Input rows | Output row |
|---|---|---|
| 2 x 2 | 0 | 0 |
| 3 x 3 | 0 and 2 | 1 |

A building without inputs or outputs omits those ports. The Core and the Engine accept items on every edge tile. An item enters a machine when a belt, splitter or junction points into an input port. Two machines placed side by side do not exchange items directly. Machine outputs do feed a splitter or junction beside them.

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
- Rotation of footprints and ports; placement rejection reasons
- Belt throughput of 300 per minute over a long line, backpressure and release, even merging and splitting
- Item accounting: `extracted + crafted + starting stock = consumed + delivered + spent on standing buildings + present`, where `present` includes the Core's stock and the inputs of unfinished crafts. Fuel counts as `consumed` when a generator converts it to stored energy
- Power shortage slows machines in proportion; separate networks stay separate
- Determinism: two runs of 10,000 ticks with the same commands have equal hashes, whether ticks are run one at a time or in batches
- Save at tick N, load, continue to tick M: equal to a run that never stopped
