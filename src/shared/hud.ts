import type { PowerKind } from './building';
import type { GuideStep } from './guide';
import type { ItemId } from './items';
import type { Look, PlanetId, PlanetKind } from './planet';
import type { LabStatus, ResearchModel, TechnologyId } from './technology';

export const SPEEDS = [1, 2, 4] as const;
export type Speed = (typeof SPEEDS)[number];

export interface ItemCount {
  item: ItemId;
  count: number;
}

/** Items per minute over the last minute. */
export interface ItemRate {
  item: ItemId;
  produced: number;
  consumed: number;
}

export interface PowerSummary {
  demandKW: number;
  /** What the generators can deliver with the fuel they have. */
  supplyKW: number;
  /** Some network cannot meet its demand. */
  shortage: boolean;
}

/** What an ore field holds, and how much of that is still in the ground. */
export interface FieldLevel {
  item: ItemId;
  left: number;
  holds: number;
}

export type MachineStatus =
  | 'working'
  /** Extracts from an empty field, which still gives a little. */
  | 'exhausted'
  /** Runs, but slowly. */
  | 'low_power'
  | 'no_power'
  /** On a frozen planet, and no Heater warms it. */
  | 'frozen'
  /** A Demon Engine without anything to eat. */
  | 'starving'
  | 'no_recipe'
  | 'no_input'
  | 'output_full'
  | 'disabled';

export type ConveyorStatus =
  | 'empty'
  | 'moving'
  /** The front item waits for room ahead. */
  | 'waiting'
  /** The building ahead does not take the front item. */
  | 'refused'
  | 'leads_nowhere';

export interface EngineProgress {
  /** Index of the current stage. Equal to `until` once all that this Engine is fed are complete. */
  stage: number;
  /** The stages that this Engine is fed. `until` is not one of them. */
  from: number;
  until: number;
  /** Which planet of the journey it stands on. `null` under linked rules. */
  place: number | null;
  demand: { item: ItemId; delivered: number; needed: number }[];
  totals: ItemCount[];
}

/** How much of the ground below a building is corrupted. Only all of it makes a machine faster. */
export type Corrupted = 'none' | 'part' | 'all';

/** What the inspector shows about one building. */
export type Inspection =
  | {
      kind: 'machine';
      id: number;
      status: MachineStatus;
      recipeId: string | null;
      /** From 0 to 1. */
      progress: number;
      powerKind: PowerKind;
      /** 0 for machines that need none. */
      powerKW: number;
      /** How well it is supplied, from 0 to 1. */
      power: number;
      corrupted: Corrupted;
      /** What a Demon Engine holds to eat. `null` for other machines. */
      feed: ItemCount[] | null;
      /** The field it extracts from. `null` for other machines, and where ore never runs out. */
      field: FieldLevel | null;
      input: ItemCount[];
      output: ItemCount[];
    }
  | {
      kind: 'lab';
      id: number;
      status: LabStatus;
      /** What it works on, or would. */
      technology: TechnologyId | null;
      /** Of the set of records it works on, from 0 to 1. */
      progress: number;
      powerKW: number;
      /** How well it is supplied, from 0 to 1. */
      power: number;
      corrupted: Corrupted;
      records: ItemCount[];
      /** What it lacks for the next set. */
      missing: ItemId[];
    }
  | { kind: 'transport'; id: number; status: ConveyorStatus; items: ItemCount[] }
  | { kind: 'storage'; id: number; items: ItemCount[]; count: number; capacity: number }
  | {
      kind: 'generator';
      id: number;
      fuelled: boolean;
      capacityKW: number;
      fuel: ItemCount[];
      network: PowerSummary | null;
    }
  | { kind: 'pole'; id: number; network: PowerSummary | null }
  /** `spreads` while it has power and corrupts the ground. */
  | { kind: 'ward'; id: number; spreads: boolean; powerKW: number; network: PowerSummary | null }
  | { kind: 'core'; id: number; stock: ItemCount[] }
  | { kind: 'heater'; id: number; lit: boolean; fuel: ItemCount[] }
  | {
      kind: 'pad';
      id: number;
      /** What its barge does. `null` for pads that are not at home. */
      barge: 'home' | 'going' | 'there' | 'returning' | null;
      /** Seconds until the barge arrives. */
      seconds: number;
      /** What the barge waits for on the ground, if it does. */
      waitsFor: 'fuel' | 'partner' | 'unloading' | 'cargo' | null;
      linked: boolean;
      /** How many items of its fuel it holds, and burns for a trip. */
      fuel: number;
      load: number;
      outgoing: ItemCount[];
      incoming: ItemCount[];
      cargo: ItemCount[];
      /** Whether the first landing can start from here. `null` once it is done. */
      landing: 'ready' | 'no_fuel' | 'cannot_afford' | null;
    }
  | {
      kind: 'gate';
      id: number;
      /** What it is made of. It takes cargo once all of that has arrived. */
      built: { item: ItemId; count: number; needed: number }[];
      cargo: ItemCount[];
      /** How many items of cargo it holds. */
      count: number;
      capacity: number;
    }
  | { kind: 'engine'; id: number }
  | { kind: 'dead_engine'; id: number };

/** Why the Engine cannot be overloaded now. */
export type DepartureProblem = 'no_gate' | 'cannot_afford' | 'already_leaving' | 'last_place';

/** Why the player cannot go to a planet of the system. */
export type ChoiceProblem = 'not_leaving' | 'not_a_planet' | 'planet_gone';

/** Why the Engine cannot land at a place. */
export type LandingProblem =
  /** Under the Engine. */
  | 'lava'
  | 'near_pole'
  | 'old_corruption'
  /** Too few crystal fields or mass graves are in reach over land and keep enough of their ore. */
  | 'cut_off'
  /** Not enough land for the Core, or for a first ore on each side. It never tells of hidden ore. */
  | 'no_room';

/** Where a journey stands. */
export interface JourneyStatus {
  /** How many planets were left. */
  place: number;
  /** Of the planet. */
  name: string;
  kind: PlanetKind;
  /** Ticks until the planet is left, or `null` until that is decided. */
  countdown: number | null;
  problem: DepartureProblem | null;
  /** What the Gate holds, without its parts and the starter kit. */
  cargo: ItemCount[];
}

/** What a planet gave, told once on the next one. Items are counted over all kinds. */
export interface DepartureSummary {
  /** The planet that was left, and the one that was reached. */
  left: string;
  here: string;
  ticks: number;
  extracted: number;
  delivered: number;
  /** Without the starter kit. */
  cargo: number;
}

/** Small summary of the game for React. Published at most 5 times per second. */
export interface HudModel {
  tick: number;
  paused: boolean;
  speed: Speed;
  engine: EngineProgress;
  /** `null` under linked rules. */
  journey: JourneyStatus | null;
  /** The planet in view. Stock and power are of this one. */
  planet: PlanetId;
  /** What the ground of the first planet looks like. */
  look: Look;
  /** Whether there is a second planet to look at. */
  landed: boolean;
  /** What the Core holds. */
  stock: ItemCount[];
  rates: ItemRate[];
  /** All networks of a kind together, or `null` while there is none. */
  power: Readonly<Record<PowerKind, PowerSummary | null>>;
  research: ResearchModel;
  technologies: readonly TechnologyId[];
  /** The next useful step. */
  guide: GuideStep | null;
  /** Details of the selected building. */
  inspection: Inspection | null;
  /** The ore field under the pointer, if it was seen. `null` where ore never runs out. */
  pointedField: FieldLevel | null;
}

/** What the UI may ask of the clock. Gameplay changes go through simulation commands instead. */
export interface ClockControls {
  togglePause(): void;
  /** Also resumes when paused. */
  setSpeed(speed: Speed): void;
}
