import type { DepositResource } from '../data/resources';
import type { Tile } from '../shared/building';
import { gridOf } from './grid';
import { hashUnit } from './noise';

const GRID = gridOf('belt');

/** A round patch of ore on a belt, with a ragged edge. */
export interface OreField extends Tile {
  readonly radius: number;
  readonly item: DepositResource;
}

/** How far the edge of a field reaches on each tile, as a share of its radius, squared. */
export function raggedEdges(edgeSeed: number): Float64Array {
  const { width, height } = GRID;
  return Float64Array.from(
    { length: width * height },
    (_, key) => (0.75 + 0.25 * hashUnit(edgeSeed, key % width, Math.floor(key / width))) ** 2,
  );
}

/** The keys of its tiles, as far as they are on the belt. */
export function tilesOf({ x, y, radius }: Omit<OreField, 'item'>, ragged: Float64Array): number[] {
  const tiles: number[] = [];
  for (let dy = -radius; dy <= radius; dy++)
    for (let dx = -radius; dx <= radius; dx++) {
      const key = GRID.key(x + dx, y + dy);
      if (dx ** 2 + dy ** 2 <= radius ** 2 * (ragged[key] ?? 0)) tiles.push(key);
    }
  return tiles;
}
