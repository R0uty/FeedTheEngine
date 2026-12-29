import { GATE, isBuiltUp } from '../data/journey';
import { addItems, itemEntries, type ItemCounts, type ItemId } from '../shared/items';
import type { GateState } from './state';

/** Whether it has all that it costs, and takes cargo now. */
export const isGateBuilt = ({ built }: Readonly<GateState>): boolean => isBuiltUp(built);

export const cargoCount = ({ cargo }: Readonly<GateState>): number =>
  itemEntries(cargo).reduce((sum, [, count]) => sum + count, 0);

/** How many more of an item it takes now: first what it is made of, then anything. */
export function gateRoomFor(gate: Readonly<GateState>, item: ItemId): number {
  if (isGateBuilt(gate)) return GATE.cargo - cargoCount(gate);
  return (GATE.cost[item] ?? 0) - (gate.built[item] ?? 0);
}

export function feedGate(gate: GateState, item: ItemId): boolean {
  if (gateRoomFor(gate, item) <= 0) return false;
  const into: ItemCounts = isGateBuilt(gate) ? gate.cargo : gate.built;
  addItems(into, item, 1);
  return true;
}
