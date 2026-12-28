import { firstOre } from '../data/engine';
import { DEPOSIT_RESOURCES, type DepositResource } from '../data/resources';
import type { Tile } from '../shared/building';
import { hash, hashUnit, valueNoise } from './noise';

export type Terrain = 'ash' | 'rock' | 'lava';

/** The unchanging ground. It is derived from the seed, so saves hold only the seed. */
export interface WorldMap {
  readonly size: number;
  /** North-west tile of the Engine, which stands in the centre. */
  readonly engineSite: Tile;
  /** North-west tile of the Core, beside the Engine on the side of the first ore. */
  readonly coreSite: Tile;
  /** Middle of the deposit of each resource that lies near the Engine. */
  readonly startDeposits: Readonly<Record<DepositResource, Tile>>;
  /** `null` outside the map. */
  terrainAt(x: number, y: number): Terrain | null;
  depositAt(x: number, y: number): DepositResource | null;
}

const SIZE = 256;
const CENTRE = SIZE / 2;
const TERRAINS = ['ash', 'rock', 'lava'] as const;
const ROCK = 1;
const LAVA = 2;

/** No lava this close to the centre, where the player starts. */
const SAFE_RADIUS = 40;
/** Scattered deposits stay out of this area; the four starting ones are placed by hand. */
const START_RADIUS = 48;
const START_DEPOSIT_RADIUS = 4;
/** Where the starting deposits may lie, relative to the centre. The seed decides which goes where. */
const START_SITES = [
  [20, 3],
  [-3, 20],
  [-20, -3],
  [3, -20],
] as const;

/** The Core's north-west corner from the centre, if the first ore is at the last start site. */
const CORE_OFFSET = { x: -9, y: -12 };
const CORE_SIZE = 4;

const CELL = 32;
const DEPOSIT_CHANCE = 0.6;

/** A different sub-seed for each use, so that the patterns are unrelated. */
const Salt = { lava: 1, rock: 2, edge: 3, start: 4, chance: 5, kind: 6, x: 7, y: 8, radius: 9 };

export function generateWorld(seed: number): WorldMap {
  const salted = (salt: number) => hash(seed, salt, 0);
  const terrain = new Uint8Array(SIZE * SIZE);
  const deposits = new Uint8Array(SIZE * SIZE); // 0 = none, otherwise resource index + 1

  const lavaSeed = salted(Salt.lava);
  const rockSeed = salted(Salt.rock);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const safe = (x - CENTRE) ** 2 + (y - CENTRE) ** 2 <= SAFE_RADIUS ** 2;
      if (!safe && valueNoise(lavaSeed, x, y, 20) > 0.74) terrain[y * SIZE + x] = LAVA;
      else if (valueNoise(rockSeed, x, y, 9) > 0.62) terrain[y * SIZE + x] = ROCK;
    }
  }

  const edgeSeed = salted(Salt.edge);
  const addDeposit = (centreX: number, centreY: number, radius: number, resource: number) => {
    for (let y = centreY - radius; y <= centreY + radius; y++) {
      for (let x = centreX - radius; x <= centreX + radius; x++) {
        const reach = radius * (0.75 + 0.25 * hashUnit(edgeSeed, x, y));
        if ((x - centreX) ** 2 + (y - centreY) ** 2 > reach ** 2) continue;
        deposits[y * SIZE + x] = resource + 1;
        if (terrain[y * SIZE + x] === LAVA) terrain[y * SIZE + x] = ROCK;
      }
    }
  };

  const firstSite = hash(seed, Salt.start, 0) % START_SITES.length;
  const startDeposits = {} as Record<DepositResource, Tile>;
  START_SITES.forEach(([dx, dy], i) => {
    const resource = (firstSite + i) % DEPOSIT_RESOURCES.length;
    const site = { x: CENTRE + dx, y: CENTRE + dy };
    addDeposit(site.x, site.y, START_DEPOSIT_RADIUS, resource);
    const name = DEPOSIT_RESOURCES[resource];
    if (name) startDeposits[name] = site;
  });

  // The start sites are quarter turns of each other, so the Core's place turns along with the ore.
  const firstOreSite = START_SITES.findIndex(
    ([dx, dy]) =>
      startDeposits[firstOre()].x === CENTRE + dx && startDeposits[firstOre()].y === CENTRE + dy,
  );
  let core = CORE_OFFSET;
  for (let i = -1; i < firstOreSite % START_SITES.length; i++) {
    if (firstOreSite === START_SITES.length - 1) break;
    core = { x: -core.y - CORE_SIZE, y: core.x };
  }

  // At most one deposit per cell, kept clear of the cell's edges, so deposits never touch.
  for (let cellY = 0; cellY < SIZE / CELL; cellY++) {
    for (let cellX = 0; cellX < SIZE / CELL; cellX++) {
      const roll = (salt: number, range: number) => hash(salted(salt), cellX, cellY) % range;
      if (hashUnit(salted(Salt.chance), cellX, cellY) >= DEPOSIT_CHANCE) continue;
      const x = cellX * CELL + 8 + roll(Salt.x, CELL - 16);
      const y = cellY * CELL + 8 + roll(Salt.y, CELL - 16);
      if ((x - CENTRE) ** 2 + (y - CENTRE) ** 2 <= START_RADIUS ** 2) continue;
      addDeposit(x, y, 3 + roll(Salt.radius, 4), roll(Salt.kind, DEPOSIT_RESOURCES.length));
    }
  }

  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < SIZE && y < SIZE;
  return {
    size: SIZE,
    engineSite: { x: CENTRE - 4, y: CENTRE - 4 },
    coreSite: { x: CENTRE + core.x, y: CENTRE + core.y },
    startDeposits,
    terrainAt: (x, y) => (inside(x, y) ? (TERRAINS[terrain[y * SIZE + x] ?? 0] ?? null) : null),
    depositAt: (x, y) =>
      inside(x, y) ? (DEPOSIT_RESOURCES[(deposits[y * SIZE + x] ?? 0) - 1] ?? null) : null,
  };
}
