import { DEPOSIT_RESOURCES } from '../data/resources';
import type { WorldMap } from '../world/generateWorld';
import type { Tile } from '../shared/building';
import { hash } from '../world/noise';
import type { Scenery } from './scenery';

// Which picture of the ground goes where. tools/art/ground.ts draws the pictures in this order.

export const GROUND_COLUMNS = 16;
/**
 * Pixels around every picture on a sheet that repeat its edge. Without them, colours of the next
 * picture would show as thin lines between tiles.
 */
export const GROUND_GAP = 32;
/** Ground drawn by code, and corruption, repeat after this many tiles in each direction. */
export const GROUND_PATTERN = 4;
/** Painted ground has large stones, which would show if they came back as soon. */
export const PAINTED_PATTERN = 8;
export const DEPOSIT_VARIANTS = 4;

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

interface Sheets {
  /** Files in public/assets. */
  readonly ground: string;
  readonly borders: string;
  readonly pattern: number;
  /** The first picture of each sheet that is of this scenery. A sheet of borders starts empty. */
  readonly firstGround: number;
  readonly firstBorder: number;
}
export const SHEETS: Readonly<Record<Scenery, Sheets>> = {
  cinder: {
    ground: 'ground.png',
    borders: 'borders.png',
    pattern: GROUND_PATTERN,
    firstGround: 0,
    firstBorder: 1,
  },
  green: {
    ground: 'ground-green.webp',
    borders: 'borders-green.png',
    pattern: PAINTED_PATTERN,
    firstGround: 0,
    firstBorder: 1,
  },
  rime: {
    ground: 'ground.png',
    borders: 'borders.png',
    pattern: GROUND_PATTERN,
    firstGround: 3 * GROUND_PATTERN ** 2,
    firstBorder: 1 + 3 * BLOBS.length,
  },
};

/**
 * Pictures of corrupted ground by tile, as `x,y`. The first sixteen repeat like the ground. The others
 * lie on the clean tiles around it, where it frays.
 */
export function corruptionTiles(corrupted: readonly Tile[]): Map<string, number> {
  const pictures = new Map<string, number>();
  for (const { x, y } of corrupted)
    pictures.set(`${x},${y}`, (y % GROUND_PATTERN) * GROUND_PATTERN + (x % GROUND_PATTERN));
  const inside = new Set(pictures.keys());
  for (const { x, y } of corrupted)
    for (const [dx, dy] of NEIGHBOURS) {
      const key = `${x + dx},${y + dy}`;
      if (pictures.has(key)) continue;
      const mask = NEIGHBOURS.reduce(
        (sum, [nx, ny], i) => (inside.has(`${x + dx + nx},${y + dy + ny}`) ? sum | (1 << i) : sum),
        0,
      );
      pictures.set(key, GROUND_PATTERN ** 2 + BLOBS.indexOf(simplified(mask)));
    }
  return pictures;
}

/** Tile numbers as rows, for the ground, its borders and its deposits. -1 is nothing. */
export function groundLayers(world: WorldMap, scenery: Scenery) {
  const rows = (tile: (x: number, y: number) => number) =>
    Array.from({ length: world.size }, (_, y) =>
      Array.from({ length: world.size }, (_, x) => tile(x, y)),
    );
  const around = (x: number, y: number, matches: (rank: number) => boolean) => {
    const mask = NEIGHBOURS.reduce((sum, [dx, dy], i) => {
      const terrain = world.terrainAt(x + dx, y + dy);
      return terrain && matches(RANK[terrain]) ? sum | (1 << i) : sum;
    }, 0);
    return BLOBS.indexOf(simplified(mask));
  };

  const { pattern, firstGround, firstBorder: first } = SHEETS[scenery];

  return {
    ground: rows((x, y) => {
      const terrain = world.terrainAt(x, y);
      // Rock goes on a little under the smooth edge of a round planet.
      const middle = (world.size - 1) / 2;
      if (!terrain && Math.hypot(x - middle, y - middle) > world.radius + UNDER_EDGE) return -1;
      const kind = RANK[terrain ?? 'rock'];
      return firstGround + kind * pattern ** 2 + (y % pattern) * pattern + (x % pattern);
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
      return kind * DEPOSIT_VARIANTS + (hash(1, x, y) % DEPOSIT_VARIANTS);
    }),
  };
}
