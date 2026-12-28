import type { BuildingType, Rotation } from '../shared/building';
import { ITEM_IDS, type ItemCounts, type ItemId } from '../shared/items';

// The state is plain JSON-serializable data. Its shape is documented in docs/SIMULATION.md.
// Changing it requires a new save version once saves are stored (Milestone 4).

interface Base<T extends BuildingType> {
  id: number;
  type: T;
  x: number;
  y: number;
  rotation: Rotation;
}

export interface MachineState extends Base<'extractor' | 'furnace'> {
  /** The player's switch. */
  enabled: boolean;
  recipeId: string | null;
  /** Inputs have been taken and a craft is in progress. */
  crafting: boolean;
  /** Work done on the craft. 1000 is one tick at full power. */
  progress: number;
  input: ItemCounts;
  output: ItemCounts;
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

export interface EngineState extends Base<'engine'> {
  /** Index into the stages; equal to their number once all are complete. */
  stage: number;
  /** Deliveries towards the current stage. */
  delivered: ItemCounts;
  /** Everything ever delivered. */
  totals: ItemCounts;
}

export type BuildingState = MachineState | ConveyorState | EngineState;

/** Lifetime counts. Every item that ever existed can be accounted for with them. */
export interface Statistics {
  extracted: ItemCounts;
  crafted: ItemCounts;
  /** Used up by completed crafts. */
  consumed: ItemCounts;
  /** Taken by the Engine. */
  delivered: ItemCounts;
  /** Lost with demolished buildings. */
  voided: ItemCounts;
}

export interface State {
  tick: number;
  /** The map is generated from this and is not part of the state. */
  seed: number;
  nextId: number;
  /** In ascending ID order. */
  buildings: BuildingState[];
  statistics: Statistics;
}

export function addItems(counts: ItemCounts, item: ItemId, amount: number): void {
  counts[item] = (counts[item] ?? 0) + amount;
}

/**
 * The kinds present and how many of each, always in the same order. Never use `Object.entries` for
 * this: key order depends on history and changes when a save is loaded.
 */
export function itemEntries(counts: Readonly<ItemCounts>): [ItemId, number][] {
  const entries: [ItemId, number][] = [];
  for (const item of ITEM_IDS) {
    const count = counts[item];
    if (count) entries.push([item, count]);
  }
  return entries;
}
