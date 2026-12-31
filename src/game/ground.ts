import { DEPOSIT_RESOURCES } from '../data/resources';
import { covers, discOf } from '../world/disc';
import type { Scar, WorldMap } from '../world/generateWorld';
import type { Grid } from '../world/grid';
import type { Tile } from '../shared/building';
import type { Scenery } from './scenery';

// Which picture of the ground goes where. tools/art/ground.ts draws the pictures in this order.

export { GROUND_COLUMNS, GROUND_GAP } from './render/groundPass';
/** Ground, ore and corruption repeat after so many tiles in each direction. */
export const GROUND_PATTERN = 8;
export const DEPOSIT_PATTERN = 4;

const NEIGHBOURS = [
  // Sides: north, east, south, west.
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
  // Corners: north-east, south-east, south-west, north-west.
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
] as const;

/** Leaves out corners next to a side that is set, since the side already covers them. */
function simplified(mask: number): number {
  let result = mask;
  for (let i = 0; i < 4; i++) {
    const sides = (1 << i) | (1 << ((i + 1) % 4));
    if (mask & sides) result &= ~(16 << i);
  }
  return result;
}

/** All ways in which a tile can border on something else: 46 of them. */
export const BLOBS: readonly number[] = [
  ...new Set(Array.from({ length: 256 }, (_, mask) => simplified(mask))),
]
  .filter((mask) => mask !== 0)
  .sort((a, b) => a - b);

/** Low ground, high ground, and what nothing stands on. */
export const RANK = { ash: 0, rock: 1, lava: 2, snow: 0, ice: 1, chasm: 2 } as const;
const DEADLY = 2;
const UNDER_EDGE = 2;
/** The first picture of what nothing stands on. No other pictures of the ground follow. */
export const FIRST_DEADLY = DEADLY * GROUND_PATTERN ** 2;

/** Files in public/assets, the same for every scenery. */
export const CORRUPTION_SHEET = 'corruption.png';
export const ORE_SHEET = 'deposits.png';

/** What the pictures of the ground follow from. */
export type Land = Pick<WorldMap, 'grid' | 'radius' | 'terrainAt' | 'depositAt'>;

interface Sheets {
  /** Files in public/assets. */
  readonly ground: string;
  readonly borders: string;
  /** The first border of this scenery on its sheet. A sheet of borders starts empty. */
  readonly firstBorder: number;
}
export const SHEETS: Readonly<Record<Scenery, Sheets>> = {
  cinder: { ground: 'ground-cinder.webp', borders: 'borders.png', firstBorder: 1 },
  green: { ground: 'ground-green.webp', borders: 'borders-green.png', firstBorder: 1 },
  rime: {
    ground: 'ground-rime.webp',
    borders: 'borders.png',
    firstBorder: 1 + 3 * BLOBS.length,
  },
};

/** The tiles that old corruption covers, as the simulation has it when a game begins. */
export function scarredTiles(scars: readonly Scar[], grid: Grid): Tile[] {
  const tiles = new Map<number, Tile>();
  for (const scar of scars) {
    const { x, y, tiles: reach } = scar;
    const disc = discOf(scar);
    const [left, top] = [Math.floor(x / 2) - reach, Math.floor(y / 2) - reach];
    for (let row = top; row <= top + 2 * reach; row++)
      for (let column = left; column <= left + 2 * reach; column++) {
        const tile = { x: grid.column(column), y: row };
        const key = grid.key(tile.x, row);
        if (key >= 0 && covers(disc, tile, grid)) tiles.set(key, tile);
      }
  }
  return [...tiles.values()];
}

/**
 * Pictures of corrupted ground by tile, as `x,y`. The first 64 repeat like the ground. The others
 * lie on the clean tiles around it, where it frays.
 */
export function corruptionTiles(corrupted: readonly Tile[], grid: Grid): Map<string, number> {
  const nameOf = (x: number, y: number) => `${grid.column(x)},${y}`;
  const pictures = new Map<string, number>();
  for (const { x, y } of corrupted)
    pictures.set(nameOf(x, y), (y % GROUND_PATTERN) * GROUND_PATTERN + (x % GROUND_PATTERN));
  const inside = new Set(pictures.keys());
  for (const { x, y } of corrupted)
    for (const [dx, dy] of NEIGHBOURS) {
      const key = nameOf(x + dx, y + dy);
      if (pictures.has(key)) continue;
      const mask = NEIGHBOURS.reduce(
        (sum, [nx, ny], i) => (inside.has(nameOf(x + dx + nx, y + dy + ny)) ? sum | (1 << i) : sum),
        0,
      );
      pictures.set(key, GROUND_PATTERN ** 2 + BLOBS.indexOf(simplified(mask)));
    }
  return pictures;
}

/** Tile numbers as rows, for the ground, its borders and its deposits. -1 is nothing. */
export function groundLayers(world: Land, scenery: Scenery) {
  const rows = (tile: (x: number, y: number) => number) =>
    Array.from({ length: world.grid.height }, (_, y) =>
      Array.from({ length: world.grid.width }, (_, x) => tile(x, y)),
    );
  const around = (x: number, y: number, matches: (rank: number) => boolean) => {
    const mask = NEIGHBOURS.reduce((sum, [dx, dy], i) => {
      const terrain = world.terrainAt(x + dx, y + dy);
      return terrain && matches(RANK[terrain]) ? sum | (1 << i) : sum;
    }, 0);
    return BLOBS.indexOf(simplified(mask));
  };

  const { firstBorder: first } = SHEETS[scenery];
  const repeated = (x: number, y: number, pattern: number) =>
    (y % pattern) * pattern + (x % pattern);

  return {
    ground: rows((x, y) => {
      const terrain = world.terrainAt(x, y);
      // Rock goes on a little under the smooth edge of a round planet.
      const middle = (world.grid.width - 1) / 2;
      if (!terrain && Math.hypot(x - middle, y - middle) > world.radius + UNDER_EDGE) return -1;
      const kind = RANK[terrain ?? 'rock'];
      return kind * GROUND_PATTERN ** 2 + repeated(x, y, GROUND_PATTERN);
    }),
    borders: rows((x, y) => {
      const terrain = world.terrainAt(x, y);
      if (!terrain) return -1;
      const rank = RANK[terrain];
      // The bank of the lava lies on the lava. Its light and the rubble of rock lie on lower ground.
      const [set, border] =
        rank === DEADLY
          ? [1, around(x, y, (other) => other < rank)]
          : [2, around(x, y, (other) => other === DEADLY)];
      if (border >= 0) return first + set * BLOBS.length + border;
      const rubble = rank === RANK.ash ? around(x, y, (other) => other === RANK.rock) : -1;
      return rubble < 0 ? -1 : first + rubble;
    }),
    deposits: rows((x, y) => {
      const resource = world.depositAt(x, y);
      if (!resource) return -1;
      const kind = DEPOSIT_RESOURCES.indexOf(resource);
      return kind * DEPOSIT_PATTERN ** 2 + repeated(x, y, DEPOSIT_PATTERN);
    }),
  };
}
