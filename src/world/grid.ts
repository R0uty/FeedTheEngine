import type { Tile } from '../shared/building';
import type { MapKind } from '../shared/planet';

/**
 * The shape of a map: how large it is, and whether its last column lies beside the first. Whatever
 * depends on that asks here. North and south never meet.
 */
export interface Grid {
  readonly width: number;
  readonly height: number;
  readonly wraps: boolean;
  /** The one name of a column. All that is stored has it. `perTile` is 2 for half tiles. */
  column(x: number, perTile?: number): number;
  /** The one number of a tile, row by row, or -1 outside. Takes any name of a column. */
  key(x: number, y: number): number;
  /** How far it is to the east, the shorter way. Negative if that leads west. */
  across(from: number, to: number, perTile?: number): number;
}

export function makeGrid(width: number, height: number, wraps: boolean): Grid {
  const size = { width, height, wraps };
  if (!wraps)
    return {
      ...size,
      column: (x) => x,
      key: (x, y) => (x < 0 || y < 0 || x >= width || y >= height ? -1 : y * width + x),
      across: (from, to) => to - from,
    };
  const column = (x: number, perTile = 1) => {
    const around = width * perTile;
    return ((x % around) + around) % around;
  };
  return {
    ...size,
    column,
    key: (x, y) => (y < 0 || y >= height ? -1 : y * width + column(x)),
    across: (from, to, perTile = 1) => {
      const around = width * perTile;
      const east = column(to - from, perTile);
      return east > around / 2 ? east - around : east;
    },
  };
}

/** Holds a square or a round map. */
const FLAT = makeGrid(256, 256, false);
/** Runs around a planet. */
const BELT = makeGrid(384, 124, true);

export const gridOf = (map: MapKind): Grid => (map === 'belt' ? BELT : FLAT);

/** The square of the distance between two places, the shorter way. */
export const squaredDistance = (grid: Grid, a: Tile, b: Tile, perTile = 1): number =>
  grid.across(a.x, b.x, perTile) ** 2 + (b.y - a.y) ** 2;
