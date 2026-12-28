import type { PowerKind } from './building';
import type { GuideStep } from './guide';
import type { ItemId } from './items';
import type { TechnologyId } from './technology';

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

export type MachineStatus =
  | 'working'
  /** Runs, but slowly. */
  | 'low_power'
  | 'no_power'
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
  /** Index of the current stage. Equal to the number of stages once all are complete. */
  stage: number;
  demand: { item: ItemId; delivered: number; needed: number }[];
  totals: ItemCount[];
}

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
      /** The ground slows it down, or speeds up a Demon Engine. */
      corrupted: boolean;
      /** What a Demon Engine holds to eat. `null` for other machines. */
      feed: ItemCount[] | null;
      input: ItemCount[];
      output: ItemCount[];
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
  /** `holds` while it keeps corruption away. */
  | { kind: 'ward'; id: number; holds: boolean; powerKW: number; network: PowerSummary | null }
  | { kind: 'core'; id: number; stock: ItemCount[] }
  | { kind: 'engine'; id: number };

/** Small summary of the game for React. Published at most 5 times per second. */
export interface HudModel {
  tick: number;
  paused: boolean;
  speed: Speed;
  engine: EngineProgress;
  /** What the Core holds. */
  stock: ItemCount[];
  rates: ItemRate[];
  /** All networks of a kind together, or `null` while there is none. */
  power: Readonly<Record<PowerKind, PowerSummary | null>>;
  /** What is left to spend on technologies. */
  insight: number;
  technologies: readonly TechnologyId[];
  /** The next useful step. */
  guide: GuideStep | null;
  /** Details of the selected building. */
  inspection: Inspection | null;
}

/** What the UI may ask of the clock. Gameplay changes go through simulation commands instead. */
export interface ClockControls {
  togglePause(): void;
  /** Also resumes when paused. */
  setSpeed(speed: Speed): void;
}
