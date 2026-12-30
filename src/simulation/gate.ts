import { GATE, isBuiltUp } from '../data/journey';
import { addItems, itemEntries, type ItemId } from '../shared/items';
import type { GateState } from './state';

/** Whether it has all that it costs, and takes cargo now. */
export const isGateBuilt = ({ built }: Readonly<GateState>): boolean => isBuiltUp(built);

export const cargoCount = ({ cargo }: Readonly<GateState>): number =>
  itemEntries(cargo).reduce((sum, [, count]) => sum + count, 0);

/** How many more of an item it is made of. */
export const partsMissing = ({ built }: Readonly<GateState>, item: ItemId): number =>
  (GATE.cost[item] ?? 0) - (built[item] ?? 0);

/** It takes what it is made of, and then anything, as long as there is no more cargo than `capacity`. */
export function feedGate(gate: GateState, item: ItemId, capacity: number): boolean {
  const isBuilt = isGateBuilt(gate);
  if (isBuilt ? cargoCount(gate) >= capacity : partsMissing(gate, item) <= 0) return false;
  addItems(isBuilt ? gate.cargo : gate.built, item, 1);
  return true;
}
