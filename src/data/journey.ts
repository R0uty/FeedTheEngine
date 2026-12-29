import { itemEntries, type ItemCounts } from '../shared/items';

// Saves are checked against these values when they are opened. After a smaller field, another cost of the
// Gate, less cargo, another kit, a shorter countdown or other stages, running games count as damaged,
// unless a migration comes with the change.

/** A planet of the journey. */
export interface Place {
  readonly name: string;
  /** The stages that its Engine is fed, as indexes. `until` is not one of them. */
  readonly from: number;
  readonly until: number;
}

export const PLACES: readonly Place[] = [
  { name: 'Cinder', from: 0, until: 6 },
  { name: 'Barrow', from: 6, until: 12 },
];

/** Comes along from the Core to the next planet, whatever else does. */
export const STARTER_KIT: Readonly<ItemCounts> = {
  iron_plate: 500,
  copper_plate: 200,
  steel: 200,
  cog: 100,
  relay: 50,
  stone: 50,
};

/** What the way to the next planet costs, and how many items of any kind can be sent along. */
export const GATE: { readonly cost: Readonly<ItemCounts>; readonly cargo: 1000 } = {
  cost: { steel: 200, resonator: 100, relay: 200 },
  cargo: 1000,
};

/** Whether a Gate with these parts has all that it costs. */
export const isBuiltUp = (parts: Readonly<ItemCounts>): boolean =>
  itemEntries(GATE.cost).every(([item, needed]) => (parts[item] ?? 0) >= needed);

/** How much ore lies below each tile, and how fast it still comes when all of that is gone. */
export const FIELD: { readonly perTile: 100; readonly emptyPercent: 10 } = {
  perTile: 100,
  emptyPercent: 10,
};

/** From the decision to leave until the planet is left. */
export const COUNTDOWN_TICKS = 1200;

/** How many tiles an Engine corrupts from its middle, by the stages completed on its planet. */
export const engineReach = (completedHere: number): number =>
  completedHere === 0 ? 0 : 10 + 3 * (completedHere - 1);
