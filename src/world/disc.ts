import { PARTS_PER_TILE } from '../data/corruption';
import type { Tile } from '../shared/building';
import type { Scar } from './generateWorld';
import type { Grid } from './grid';

/** Corrupted ground: `x` and `y` are its middle in half tiles, `reach` is in parts of a tile. */
export interface Disc {
  readonly x: number;
  readonly y: number;
  readonly reach: number;
}

export const discOf = ({ x, y, tiles }: Scar): Disc => ({ x, y, reach: tiles * PARTS_PER_TILE });

/** Whether the middle of a tile lies within reach. In integers, so equal in every browser. */
export function covers({ x, y, reach }: Disc, tile: Tile, grid: Grid): boolean {
  const [dx, dy] = [grid.across(x, 2 * tile.x + 1, 2), 2 * tile.y + 1 - y];
  return (dx * dx + dy * dy) * PARTS_PER_TILE ** 2 <= (2 * reach) ** 2;
}
