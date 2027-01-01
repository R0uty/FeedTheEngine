import type {
  BuildingType,
  GeneratorType,
  MachineType,
  PoleType,
  Rotation,
  Tile,
} from '../shared/building';
import type { SeenRows } from '../world/sight';
import type { ItemCounts, ItemId } from '../shared/items';
import type { TechnologyId } from '../shared/technology';
import type { Look, MapKind, StarSystem } from '../shared/planet';

// The state is plain JSON-serializable data. Its shape is documented in docs/SIMULATION.md.
// Changing it requires a new save version in src/saves.

interface Base<T extends BuildingType> {
  id: number;
  type: T;
  x: number;
  y: number;
  rotation: Rotation;
}

export interface MachineState extends Base<MachineType> {
  /** The player's switch. */
  enabled: boolean;
  recipeId: string | null;
  /** Inputs have been taken and a craft is in progress. */
  crafting: boolean;
  /** Work done on the craft. 1000 is one tick at full power. */
  progress: number;
  input: ItemCounts;
  output: ItemCounts;
  /** Only Demon Engines have it. */
  feed?: Feed;
}

/** Uses up records for a technology. */
export interface LabState extends Base<'research_lab'> {
  /** The player's switch. */
  enabled: boolean;
  input: ItemCounts;
  /** The set of records it works on. It counts for this technology, whatever is chosen by then. */
  work: LabWork | null;
}

export interface LabWork {
  technology: TechnologyId;
  /** Work done on the set. 1000 is one tick at full power. */
  progress: number;
}

/** What a Demon Engine holds to eat. */
export interface Feed {
  items: ItemCounts;
  /** Work it will still do for the piece it ate last. 1000 is one tick at normal speed. */
  left: number;
}

export interface BeltItem {
  item: ItemId;
  /** From 0 at the entry to 256 at the exit. */
  pos: number;
  /** The side it came from: 0 rear, 1 left, 2 right. Only drawing uses it. */
  from: Side;
}

export type Side = 0 | 1 | 2;

export interface ConveyorState extends Base<'conveyor'> {
  /** Front first. */
  items: BeltItem[];
  /** The side whose turn it is when several feed this conveyor. */
  nextInput: Side;
}

export interface SplitterState extends Base<'splitter'> {
  item: ItemId | null;
  /** The output whose turn it is: 0 front, 1 left, 2 right. */
  nextOutput: Side;
}

export interface JunctionState extends Base<'junction'> {
  /** What crosses from west to east or back, and from north to south or back. */
  lanes: [JunctionLane, JunctionLane];
}
/** `direction` is where the item is going. */
export type JunctionLane = { item: ItemId; direction: Rotation } | null;

export interface StorageState extends Base<'storage'> {
  /** Oldest first. */
  items: ItemId[];
}

export interface GeneratorState extends Base<GeneratorType> {
  fuel: ItemCounts;
  /** What is left of the fuel being burnt, in joules. */
  energy: number;
}

/** The Blight Beacon, which spreads corruption while it has any power. It was once a Ward, and saves know it by that name. */
export type WardState = Base<'ward'>;

export type PoleState = Base<PoleType>;

export interface HeaterState extends Base<'heater'> {
  fuel: ItemCounts;
  /** Ticks that the piece it burns will last. */
  left: number;
}

export interface PadState extends Base<'barge_pad'> {
  /** ID of the pad on the other planet that its barge flies to. */
  partner: number | null;
  /** Only pads at home hold fuel. */
  fuel: ItemCounts;
  /** Waiting to leave, oldest first. */
  outgoing: ItemId[];
  /** Arrived, oldest first. */
  incoming: ItemId[];
  /** Belongs to the pad at home. `null` for pads elsewhere. */
  barge: Barge | null;
}

export interface Barge {
  at: 'home' | 'going' | 'there' | 'returning';
  /** Ticks until it arrives. 0 while it stands on a pad. */
  left: number;
  cargo: ItemId[];
}

/** The way to the next planet. */
export interface GateState extends Base<'gate'> {
  /** What it is made of, as far as that has arrived. */
  built: ItemCounts;
  cargo: ItemCounts;
  /** The starter kit from the Core. Empty until the countdown. */
  kit: ItemCounts;
}

/** What lies on the second planet. Nothing can be done with it but to break pieces off around it. */
export type DeadEngineState = Base<'dead_engine'>;

export interface EngineState extends Base<'engine'> {
  /** Index into the stages; equal to `until` once all that it is fed are complete. */
  stage: number;
  /** The stages that it is fed. `until` is not one of them. */
  from: number;
  until: number;
  /** Deliveries towards the current stage. */
  delivered: ItemCounts;
  /** Everything ever delivered. */
  totals: ItemCounts;
}

export interface CoreState extends Base<'core'> {
  stock: ItemCounts;
}

export type BuildingState =
  | MachineState
  | LabState
  | ConveyorState
  | SplitterState
  | JunctionState
  | StorageState
  | GeneratorState
  | PoleState
  | WardState
  | HeaterState
  | PadState
  | GateState
  | DeadEngineState
  | EngineState
  | CoreState;

/** Lifetime counts. Every item that ever existed can be accounted for with them. */
export interface Statistics {
  extracted: ItemCounts;
  crafted: ItemCounts;
  /** Used up by completed crafts, or burnt. */
  consumed: ItemCounts;
  /** Taken by the Engine. */
  delivered: ItemCounts;
  /** Left behind on a planet that is no more. */
  lost: ItemCounts;
}

/** Lies around a Demon Engine or the Engine. After a Demon Engine is gone it stays for a while. */
export interface Corruption {
  /** The middle, in half tiles: that of a building with an even size lies on a corner. */
  x: number;
  y: number;
  /** In parts of a tile, see src/data/corruption.ts. */
  reach: number;
}

/** One map and what is on it. */
export interface PlanetState {
  /** In ascending ID order. */
  buildings: BuildingState[];
  /** Oldest first. */
  corruption: Corruption[];
  /** Which tiles were ever in sight, as in src/world/sight.ts. */
  seen: SeenRows;
  /** How much was taken from each ore field, in ascending order of the fields. */
  taken: [field: number, count: number][];
}

export interface Journey {
  /** How many planets were left: index into the legs in src/data/journey.ts. */
  place: number;
  system: StarSystem;
  /** Which planet of the system this is. */
  planet: number;
  /** Ticks until the planet is left, once that is decided. At 0 time stands still until the player chooses the next. */
  countdown: number | null;
  /** The tick in which this planet was reached. */
  arrived: number;
  /** The statistics at that time. */
  before: Statistics;
  /** What the planet before this one gave. */
  left: Farewell | null;
}

export interface Farewell {
  /** Which planet of the system it was. */
  planet: number;
  ticks: number;
  extracted: ItemCounts;
  delivered: ItemCounts;
  cargo: ItemCounts;
}

/** What the player decided about research, and how far it is. */
export interface ResearchState {
  /** What all Labs work on, from the next set of records on. */
  chosen: TechnologyId | null;
  /** Sets of records used so far, for technologies that are begun but not known. */
  done: Partial<Record<TechnologyId, number>>;
  /** Sets that need no records any more: what was left of the Insight of an earlier version. */
  credit: number;
}

export interface State {
  tick: number;
  /** The maps are generated from this and are not part of the state. */
  seed: number;
  /** Which kind of maps. Games from before there were round planets stay on their square ones. */
  map: MapKind;
  /** Where the Engine of the first planet landed, which a belt is made from too. `null` on flat maps. */
  landing: Tile | null;
  /** What the first planet looks like. Nothing in the simulation depends on it. */
  look: Look;
  /** No two buildings share an ID, not even on different planets. */
  nextId: number;
  /** `null` until the player has landed there. */
  planets: { home: PlanetState; frozen: PlanetState | null };
  /** Those that are known, oldest first. What the stages open is not stored, as it follows from them. */
  technologies: TechnologyId[];
  research: ResearchState;
  statistics: Statistics;
  /** `null` under linked rules. */
  journey: Journey | null;
}
