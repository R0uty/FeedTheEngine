import type { ItemId } from './items';

export const SPEEDS = [1, 2, 4] as const;
export type Speed = (typeof SPEEDS)[number];

export interface ItemCount {
  item: ItemId;
  count: number;
}

export type MachineStatus = 'working' | 'no_input' | 'output_full' | 'disabled';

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
      recipe: string | null;
      /** From 0 to 1. */
      progress: number;
      input: ItemCount[];
      output: ItemCount[];
    }
  | { kind: 'conveyor'; id: number; status: ConveyorStatus; items: ItemCount[] }
  | { kind: 'engine'; id: number };

/** Small summary of the game for React. Published at most 5 times per second. */
export interface HudModel {
  tick: number;
  paused: boolean;
  speed: Speed;
  engine: EngineProgress;
  /** Details of the selected building. */
  inspection: Inspection | null;
}

/** What the UI may ask of the clock. Gameplay changes go through simulation commands instead. */
export interface ClockControls {
  togglePause(): void;
  /** Also resumes when paused. */
  setSpeed(speed: Speed): void;
}
