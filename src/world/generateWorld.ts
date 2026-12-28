import { firstOre } from '../data/engine';
import {
  BASIC_DEPOSITS,
  DEPOSIT_RESOURCES,
  type BasicDeposit,
  type DepositResource,
  type DistantDeposit,
} from '../data/resources';
import type { Tile } from '../shared/building';
import type { PlanetId } from '../shared/planet';
import { hash, hashUnit, valueNoise } from './noise';

/** Low ground, high ground, and what nothing can stand on: first at home, then on the frozen planet. */
export type Terrain = 'ash' | 'rock' | 'lava' | 'snow' | 'ice' | 'chasm';

/** The unchanging ground. It is derived from the seed, so saves hold only the seed. */
export interface WorldMap {
  readonly planet: PlanetId;
  readonly size: number;
  /** North-west tile of the Engine. At home it stands in the centre; elsewhere it is dead. */
  readonly engineSite: Tile;
  /** North-west tile of the Core. At home it is beside the Engine on the side of the first ore. */
  readonly coreSite: Tile;
  /** North-west tile of the Barge Pad that a landing brings. `null` at home. */
  readonly padSite: Tile | null;
  /** Middle of the deposit of each basic resource that lies near the centre. */
  readonly startDeposits: Readonly<Partial<Record<BasicDeposit, Tile>>>;
  /** Middle of the deposits of each other resource, far from the centre. Empty if there are none. */
  readonly distantDeposits: Readonly<Record<DistantDeposit, readonly Tile[]>>;
  /** `null` outside the map. */
  terrainAt(x: number, y: number): Terrain | null;
  depositAt(x: number, y: number): DepositResource | null;
}

const SIZE = 256;
const CENTRE = SIZE / 2;
const TERRAINS = {
  home: ['ash', 'rock', 'lava'],
  frozen: ['snow', 'ice', 'chasm'],
} as const;
/** What lies in the ground near the centre. The frozen planet has no coal. */
const BASICS: Readonly<Record<PlanetId, readonly BasicDeposit[]>> = {
  home: BASIC_DEPOSITS,
  frozen: ['iron_ore', 'copper_ore', 'stone'],
};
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

/** Holds four Deep Extractors. */
const DISTANT_RADIUS = 6;
/** How far the middle of a deposit is from the centre. */
const DISTANCES = {
  crystal: { near: 44, far: 56 },
  soul_essence: { near: 64, far: 84 },
} as const;

/** The dead Engine on the frozen planet, and the Still Iron around it. */
const DEAD_ENGINE_SIZE = 8;
const DEAD_ENGINE_DISTANCE = { near: 44, far: 54 };
const STILL_IRON_RADIUS = 14;

/** A different sub-seed for each use, so that the patterns are unrelated. */
const Salt = {
  lava: 1,
  rock: 2,
  edge: 3,
  start: 4,
  chance: 5,
  kind: 6,
  x: 7,
  y: 8,
  radius: 9,
  crystal: 10,
  soul_essence: 11,
  frozen: 12,
  dead_engine: 13,
};

export function generateWorld(gameSeed: number, planet: PlanetId = 'home'): WorldMap {
  const seed = planet === 'home' ? gameSeed : hash(gameSeed, Salt.frozen, 0);
  const basics = BASICS[planet];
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
  const startDeposits: Partial<Record<BasicDeposit, Tile>> = {};
  START_SITES.forEach(([dx, dy], i) => {
    const resource = (firstSite + i) % START_SITES.length;
    const name = basics[resource];
    if (!name) return;
    const site = { x: CENTRE + dx, y: CENTRE + dy };
    addDeposit(site.x, site.y, START_DEPOSIT_RADIUS, DEPOSIT_RESOURCES.indexOf(name));
    startDeposits[name] = site;
  });

  // The start sites are quarter turns of each other, so the Core's place turns along with the ore.
  const ore = startDeposits[firstOre()];
  const firstOreSite = START_SITES.findIndex(
    ([dx, dy]) => ore?.x === CENTRE + dx && ore.y === CENTRE + dy,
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
      const kind = basics[roll(Salt.kind, basics.length)];
      if (kind) addDeposit(x, y, 3 + roll(Salt.radius, 4), DEPOSIT_RESOURCES.indexOf(kind));
    }
  }

  // Last, in the order they came into the game, and only where nothing lies: older maps stay as
  // they were.
  const addDistant = (resource: keyof typeof DISTANCES) => {
    const sites = distantSites(terrain, deposits, salted(Salt[resource]), DISTANCES[resource]);
    for (const { x, y } of sites)
      addDeposit(x, y, DISTANT_RADIUS, DEPOSIT_RESOURCES.indexOf(resource));
    return sites;
  };
  const distantDeposits: Record<DistantDeposit, readonly Tile[]> = {
    crystal: [],
    soul_essence: [],
    still_iron: [],
  };
  let engineSite = { x: CENTRE - 4, y: CENTRE - 4 };
  if (planet === 'home') {
    distantDeposits.crystal = addDistant('crystal');
    distantDeposits.soul_essence = addDistant('soul_essence');
  } else {
    const middle = deadEngineSite(terrain, salted(Salt.dead_engine));
    distantDeposits.still_iron = [middle];
    engineSite = { x: middle.x - DEAD_ENGINE_SIZE / 2, y: middle.y - DEAD_ENGINE_SIZE / 2 };
    clear(deposits, middle);
    addDeposit(middle.x, middle.y, STILL_IRON_RADIUS, DEPOSIT_RESOURCES.indexOf('still_iron'));
    for (let y = 0; y < DEAD_ENGINE_SIZE; y++)
      for (let x = 0; x < DEAD_ENGINE_SIZE; x++)
        deposits[(engineSite.y + y) * SIZE + engineSite.x + x] = 0;
  }

  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < SIZE && y < SIZE;
  return {
    planet,
    size: SIZE,
    engineSite,
    // On the frozen planet, the Core and the pad stand side by side in the centre.
    coreSite:
      planet === 'home'
        ? { x: CENTRE + core.x, y: CENTRE + core.y }
        : { x: CENTRE + 3, y: CENTRE - 3 },
    padSite: planet === 'home' ? null : { x: CENTRE - 6, y: CENTRE - 3 },
    startDeposits,
    distantDeposits,
    terrainAt: (x, y) =>
      inside(x, y) ? (TERRAINS[planet][terrain[y * SIZE + x] ?? 0] ?? null) : null,
    depositAt: (x, y) =>
      inside(x, y) ? (DEPOSIT_RESOURCES[(deposits[y * SIZE + x] ?? 0) - 1] ?? null) : null,
  };
}

/** Where the dead Engine lies: anywhere at that distance that can be reached over land. */
function deadEngineSite(terrain: Uint8Array, seed: number): Tile {
  const reachable = landFromCentre(terrain);
  const { near, far } = DEAD_ENGINE_DISTANCE;
  const isFree = (centreX: number, centreY: number) => {
    for (let y = centreY - STILL_IRON_RADIUS; y <= centreY + STILL_IRON_RADIUS; y++)
      for (let x = centreX - STILL_IRON_RADIUS; x <= centreX + STILL_IRON_RADIUS; x++)
        if (!reachable[y * SIZE + x]) return false;
    return true;
  };
  const places: Tile[] = [];
  for (let y = CENTRE - far; y <= CENTRE + far; y++)
    for (let x = CENTRE - far; x <= CENTRE + far; x++) {
      const distance2 = (x - CENTRE) ** 2 + (y - CENTRE) ** 2;
      if (distance2 >= near ** 2 && distance2 <= far ** 2) places.push({ x, y });
    }
  // Most seeds have a place without any chasm. If not, the ore fills what is there.
  const free = places.filter(({ x, y }) => isFree(x, y));
  const chosen = free.length > 0 ? free : places.filter(({ x, y }) => reachable[y * SIZE + x]);
  const site = chosen[hash(seed, 0, 0) % chosen.length];
  if (!site) throw new Error('The map has no place for the dead Engine');
  return site;
}

/** Takes other deposits away that would touch the Still Iron. */
function clear(deposits: Uint8Array, { x: centreX, y: centreY }: Tile): void {
  const reach = STILL_IRON_RADIUS + 8;
  for (let y = centreY - reach; y <= centreY + reach; y++)
    for (let x = centreX - reach; x <= centreX + reach; x++) deposits[y * SIZE + x] = 0;
}

/** Two places on opposite sides, on free ground that can be reached over land. */
function distantSites(
  terrain: Uint8Array,
  deposits: Uint8Array,
  seed: number,
  { near, far }: { near: number; far: number },
): Tile[] {
  const reachable = landFromCentre(terrain);
  const isFree = (centreX: number, centreY: number) => {
    // One tile more, so that it never touches another deposit.
    const reach = DISTANT_RADIUS + 1;
    for (let y = centreY - reach; y <= centreY + reach; y++)
      for (let x = centreX - reach; x <= centreX + reach; x++)
        if (!reachable[y * SIZE + x] || deposits[y * SIZE + x]) return false;
    return true;
  };
  const places: Tile[] = [];
  for (let y = CENTRE - far; y <= CENTRE + far; y++) {
    for (let x = CENTRE - far; x <= CENTRE + far; x++) {
      const distance2 = (x - CENTRE) ** 2 + (y - CENTRE) ** 2;
      if (distance2 < near ** 2 || distance2 > far ** 2) continue;
      if (isFree(x, y)) places.push({ x, y });
    }
  }
  for (let i = 0; i < places.length; i++) {
    const first = places[(hash(seed, 0, 0) + i) % places.length];
    if (!first) continue;
    const opposite = places.filter((place) => isOpposite(first, place));
    const second = opposite[hash(seed, 1, 0) % opposite.length];
    if (second) return [first, second];
  }
  throw new Error('The map has no place for a distant deposit');
}

/** More than 120 degrees apart, seen from the centre. In integers, so equal in every browser. */
function isOpposite(a: Tile, b: Tile): boolean {
  const [ax, ay, bx, by] = [a.x - CENTRE, a.y - CENTRE, b.x - CENTRE, b.y - CENTRE];
  const dot = ax * bx + ay * by;
  return dot < 0 && 4 * dot ** 2 > (ax ** 2 + ay ** 2) * (bx ** 2 + by ** 2);
}

/** Marks every tile that can be reached from the centre without crossing lava. */
function landFromCentre(terrain: Uint8Array): Uint8Array {
  const reached = new Uint8Array(SIZE * SIZE);
  const open = [CENTRE * SIZE + CENTRE];
  for (let tile = open.pop(); tile !== undefined; tile = open.pop()) {
    if (reached[tile] || terrain[tile] === LAVA) continue;
    reached[tile] = 1;
    const x = tile % SIZE;
    if (x > 0) open.push(tile - 1);
    if (x < SIZE - 1) open.push(tile + 1);
    if (tile >= SIZE) open.push(tile - SIZE);
    if (tile < SIZE * (SIZE - 1)) open.push(tile + SIZE);
  }
  return reached;
}
