import { BARGE } from '../data/barges';
import { addItems, type ItemId } from '../shared/items';
import type { BuildingState, PadState, Statistics } from './state';

export const isPad = (building: Readonly<BuildingState>): building is PadState =>
  building.type === 'barge_pad';

export const isFuelled = ({ fuel }: Readonly<PadState>): boolean =>
  (fuel[BARGE.fuel] ?? 0) >= BARGE.fuelPerTrip;

/** Barges are fuelled at home, by a port of its own. Elsewhere, both ports take cargo. */
export const isFuelPort = ({ barge }: Readonly<PadState>, port: number): boolean =>
  barge !== null && port === BARGE.fuelPort;

export function acceptBargeFuel({ fuel }: PadState, item: ItemId): boolean {
  if (item !== BARGE.fuel || (fuel[item] ?? 0) >= BARGE.fuelStore) return false;
  addItems(fuel, item, 1);
  return true;
}

export function acceptCargo({ outgoing }: PadState, item: ItemId, load: number): boolean {
  if (outgoing.length >= load) return false;
  outgoing.push(item);
  return true;
}

export function burnTrip(pad: PadState, statistics: Statistics): void {
  addItems(pad.fuel, BARGE.fuel, -BARGE.fuelPerTrip);
  addItems(statistics.consumed, BARGE.fuel, BARGE.fuelPerTrip);
}

/** Moves what fits. Returns whether the barge is empty now. */
function unload(cargo: ItemId[], pad: PadState, load: number): boolean {
  const room = Math.max(load - pad.incoming.length, 0);
  pad.incoming.push(...cargo.splice(0, room));
  return cargo.length === 0;
}

/** One tick of the barge of a pad at home. `partner` is the pad it flies to, if there is one. */
export function stepBarge(
  pad: PadState,
  partner: PadState | undefined,
  load: number,
  statistics: Statistics,
): void {
  const { barge } = pad;
  if (!barge) return;
  switch (barge.at) {
    case 'home':
      if (!unload(barge.cargo, pad, load) || !partner || !isFuelled(pad)) return;
      if (pad.outgoing.length === 0 && partner.outgoing.length === 0) return;
      burnTrip(pad, statistics);
      barge.cargo = pad.outgoing.splice(0, load);
      barge.at = 'going';
      barge.left = BARGE.ticks;
      return;
    case 'there':
      // Without a pad to land on, it takes everything back.
      if (partner) {
        if (!unload(barge.cargo, partner, load)) return;
        barge.cargo = partner.outgoing.splice(0, load);
      }
      barge.at = 'returning';
      barge.left = BARGE.ticks;
      return;
    case 'going':
    case 'returning':
      barge.left -= 1;
      if (barge.left > 0) return;
      barge.at = barge.at === 'going' ? 'there' : 'home';
      // It unloads as it lands.
      stepBarge(pad, partner, load, statistics);
  }
}
