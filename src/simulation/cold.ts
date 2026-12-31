import { BUILDINGS, HEATER } from '../data/buildings';
import { isDemonType, isWorkerType, type Located } from '../shared/building';
import { addItems, type ItemId } from '../shared/items';
import type { Grid } from '../world/grid';
import type { BuildingState, HeaterState, Statistics } from './state';

/** Pieces that a Heater holds besides the one it burns. */
const FUEL_BUFFER = 2;

export const isLit = ({ fuel, left }: Readonly<HeaterState>): boolean =>
  left > 0 || (fuel[HEATER.fuel] ?? 0) > 0;

export function acceptHeat({ fuel }: HeaterState, item: ItemId): boolean {
  if (item !== HEATER.fuel || (fuel[item] ?? 0) >= FUEL_BUFFER) return false;
  addItems(fuel, item, 1);
  return true;
}

/** A Heater burns all the time. `lasts` is for how many ticks a piece of fuel does. */
export function stepHeater(heater: HeaterState, statistics: Statistics, lasts: number): void {
  if (!isLit(heater)) return;
  if (heater.left === 0) {
    addItems(heater.fuel, HEATER.fuel, -1);
    addItems(statistics.consumed, HEATER.fuel, 1);
    heater.left = lasts;
  }
  heater.left -= 1;
}

/** Where a frozen planet is warm at one moment. */
export class Warmth {
  readonly #lit: readonly HeaterState[];
  readonly #grid: Grid;

  constructor(buildings: readonly BuildingState[], grid: Grid) {
    this.#grid = grid;
    this.#lit = buildings.filter(
      (building): building is HeaterState => building.type === 'heater' && isLit(building),
    );
  }

  /** Whether a building lies wholly within reach of one Heater that burns. */
  covers({ type, x, y }: Located): boolean {
    const { size } = BUILDINGS[type];
    const far = BUILDINGS.heater.size + HEATER.reach;
    return this.#lit.some((heater) => {
      const [dx, dy] = [this.#grid.across(heater.x, x), y - heater.y];
      return dx >= -HEATER.reach && dy >= -HEATER.reach && dx + size <= far && dy + size <= far;
    });
  }

  /** Demon Engines do not feel the cold, and only machines and Labs mind it. */
  stops(building: Located): boolean {
    const { type } = building;
    return isWorkerType(type) && !isDemonType(type) && !this.covers(building);
  }
}
