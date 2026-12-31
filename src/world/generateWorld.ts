import { firstOre } from '../data/engine';
import {
  BASIC_DEPOSITS,
  DEPOSIT_RESOURCES,
  type BasicDeposit,
  type DepositResource,
  type DistantDeposit,
} from '../data/resources';
import type { Tile } from '../shared/building';
import { KINDS, SCAR } from '../data/kinds';
import type { Character, MapKind, PlanetId, PlanetKind } from '../shared/planet';
import { characterOf, rulesOf, SQUARE, type Rules } from './character';
import { gridOf, type Grid } from './grid';
import { hash, hashUnit, valueNoise } from './noise';

/** Low ground, high ground, and what nothing can stand on: first at home, then on the frozen planet. */
export type Terrain = 'ash' | 'rock' | 'lava' | 'snow' | 'ice' | 'chasm';

/**
 * The unchanging ground. It is derived from the seed, so saves hold only the seed. All places in it
 * have the names of their columns. The two questions at the end take any name.
 */
export interface WorldMap {
  readonly planet: PlanetId;
  readonly grid: Grid;
  /** Where a game begins. On a flat map, that is its middle. */
  readonly start: Tile;
  /** Of a round map, in tiles from its middle. Beyond it there is nothing. */
  readonly radius: number;
  readonly character: Character;
  readonly kind: PlanetKind;
  /** Where old corruption lies. In half tiles, and its reach in tiles. */
  readonly scars: readonly Scar[];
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
  /** `null` outside the map, also in the corners around a round one. */
  terrainAt(x: number, y: number): Terrain | null;
  depositAt(x: number, y: number): DepositResource | null;
}

/** `x` is even and `y` odd. The middle of a building never is, so no Demon Engine shares one. */
export interface Scar {
  readonly x: number;
  readonly y: number;
  readonly tiles: number;
}

/** Of the square that holds a flat map, also a round one. In tiles. */
const SIZE = gridOf('square').width;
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
/** Beyond the edge of a round planet. */
const NOTHING = 3;

/** Of a round planet. A strip of rock runs along its edge. */
const RADIUS = 124;
const RIM = 3;

/** Scattered deposits stay out of this area; the four starting ones are placed by hand. */
const START_RADIUS = 48;
/** The starting deposits lie on the four sides of the centre. The seed decides which goes where. */
const SIDES = 4;
/** How far out a starting deposit lies, and how far to the side. Seen from the centre, looking out. */
const SQUARE_START = { out: 20, aside: 3 };

/** The Core's north-west corner from the centre, if the first ore is at the last start site. */
const CORE_OFFSET = { x: -9, y: -12 };
const CORE_SIZE = 4;

const CELL = 32;

/** Holds four Deep Extractors. */
const DISTANT_RADIUS = 6;
/** How far the middle of a deposit is from the centre. */
const DISTANCES = {
  crystal: { near: 44, far: 56 },
  soul_essence: { near: 64, far: 84 },
} as const;
/** The second two of a kind of planet that has four. They get what room is left. */
const MORE_DISTANCES = {
  crystal: { near: 44, far: 72 },
  soul_essence: { near: 60, far: 100 },
} as const;

/** The least distance from the centre to a patch of old corruption, and between two middles. */
const SCAR_FROM_CENTRE = 40;
const SCARS_APART = 32;

/** The dead Engine on the frozen planet, and the Still Iron around it. */
const DEAD_ENGINE_SIZE = 8;
const DEAD_ENGINE_DISTANCE = { near: 44, far: 54 };
const STILL_IRON_RADIUS = 14;
/** Other deposits are taken away this far around it. */
const STILL_IRON_CLEARING = STILL_IRON_RADIUS + 8;
const MOST_START_RADIUS = 5;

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
  out: 14,
  aside: 15,
  more_crystal: 16,
  more_soul_essence: 17,
  scars: 18,
};

/** With this little lava left, nothing is ever cut off. */
const MOST_ATTEMPTS = 12;

export function generateWorld(
  gameSeed: number,
  planet: PlanetId = 'home',
  map: MapKind = 'square',
  kind: PlanetKind = 'ordinary',
): WorldMap {
  if (map === 'belt') throw new Error('There are no planets on a belt yet');
  const seed = planet === 'home' ? gameSeed : hash(gameSeed, Salt.frozen, 0);
  const character: Character =
    map === 'round' ? characterOf(gameSeed, planet) : { terrain: 'plains', ore: 'even' };
  if (map === 'square') {
    const world = tryWorld(seed, planet, character, kind, SQUARE, null);
    if (world) return world;
  } else
    for (let attempt = 0; attempt < MOST_ATTEMPTS; attempt++) {
      const world = tryWorld(seed, planet, character, kind, rulesOf(character, attempt), RADIUS);
      if (world) return world;
    }
  throw new Error('The map has no place for what the Engine needs');
}

/** `null` if lava leaves no place for something that every game needs. */
function tryWorld(
  seed: number,
  planet: PlanetId,
  character: Character,
  kind: PlanetKind,
  rules: Rules,
  /** `null` for a square map. */
  radius: number | null,
): WorldMap | null {
  const basics = BASICS[planet];
  const salted = (salt: number) => hash(seed, salt, 0);
  const terrain = new Uint8Array(SIZE * SIZE);
  /** Measured from the middle of the tile, in half tiles, so that all numbers are whole. */
  const within = (x: number, y: number, reach: number) =>
    (2 * x + 1 - SIZE) ** 2 + (2 * y + 1 - SIZE) ** 2 <= (2 * reach) ** 2;
  const deposits = new Uint8Array(SIZE * SIZE); // 0 = none, otherwise resource index + 1

  const lavaSeed = salted(Salt.lava);
  const rockSeed = salted(Salt.rock);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const safe = (x - CENTRE) ** 2 + (y - CENTRE) ** 2 <= rules.safeRadius ** 2;
      if (radius !== null && !within(x, y, radius - RIM))
        terrain[y * SIZE + x] = within(x, y, radius) ? ROCK : NOTHING;
      else if (!safe && valueNoise(lavaSeed, x, y, rules.lava.scale) > rules.lava.level)
        terrain[y * SIZE + x] = LAVA;
      else if (valueNoise(rockSeed, x, y, rules.rock.scale) > rules.rock.level)
        terrain[y * SIZE + x] = ROCK;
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

  const firstSite = hash(seed, Salt.start, 0) % SIDES;
  const kindAt = (side: number) => basics[(firstSite + side) % SIDES];
  const startDeposits: Partial<Record<BasicDeposit, Tile>> = {};
  for (let side = 0; side < SIDES; side++) {
    const name = kindAt(side);
    if (!name) continue;
    const { out, aside } =
      radius === null ? SQUARE_START : startSite(seed, side, name === firstOre());
    const site = turned({ x: aside, y: -out }, side + 1);
    site.x += CENTRE;
    site.y += CENTRE;
    addDeposit(site.x, site.y, rules.startRadius, DEPOSIT_RESOURCES.indexOf(name));
    startDeposits[name] = site;
  }

  // The Core's place turns along with the ore. It is given by its corner, which turns into another.
  const oreSide = Array.from({ length: SIDES }, (_, side) => kindAt(side)).indexOf(firstOre());
  let core = CORE_OFFSET;
  for (let i = 0; i < (oreSide + 1) % SIDES; i++) core = { x: -core.y - CORE_SIZE, y: core.x };

  // On a square map without a free place, the ore fills what is there.
  const findDeadSite = () =>
    deadEngineSite(
      terrain,
      salted(Salt.dead_engine),
      radius === null ? null : Object.values(startDeposits),
    );
  // On round planets it comes first, so that no other deposit is cut in half.
  const deadSite = planet === 'frozen' && radius !== null ? findDeadSite() : null;

  // At most one deposit per cell, kept clear of the cell's edges, so deposits never touch.
  const { chance, margin, least, most } = rules.deposits;
  let scattered = 0;
  for (let cellY = 0; cellY < SIZE / CELL; cellY++) {
    for (let cellX = 0; cellX < SIZE / CELL; cellX++) {
      const roll = (salt: number, range: number) => hash(salted(salt), cellX, cellY) % range;
      if (hashUnit(salted(Salt.chance), cellX, cellY) >= chance) continue;
      const x = cellX * CELL + margin + roll(Salt.x, CELL - 2 * margin);
      const y = cellY * CELL + margin + roll(Salt.y, CELL - 2 * margin);
      if (radius !== null && !within(x, y, radius - RIM - most - 1)) continue;
      if (deadSite && squareDistance(deadSite, { x, y }) <= STILL_IRON_CLEARING + most) continue;
      if ((x - CENTRE) ** 2 + (y - CENTRE) ** 2 <= START_RADIUS ** 2) continue;
      // On round planets the kinds take turns in a mixed order, so that none is ever missing.
      const [round, turn] = [Math.floor(scattered / basics.length), scattered % basics.length];
      const first = hash(salted(Salt.kind), round, 0);
      const step = first % 2 === 0 ? turn : basics.length - turn;
      const kind =
        radius === null
          ? basics[roll(Salt.kind, basics.length)]
          : basics[((first >>> 1) + step) % basics.length];
      scattered++;
      if (kind)
        addDeposit(
          x,
          y,
          least + roll(Salt.radius, most - least + 1),
          DEPOSIT_RESOURCES.indexOf(kind),
        );
    }
  }

  // Last, in the order they came into the game, and only where nothing lies: older maps stay as
  // they were.
  const addDistant = (resource: keyof typeof DISTANCES, isMore = false) => {
    const salt = Salt[isMore ? (`more_${resource}` as const) : resource];
    const distances = (isMore ? MORE_DISTANCES : DISTANCES)[resource];
    const sites = distantSites(terrain, deposits, salted(salt), distances);
    for (const { x, y } of sites ?? [])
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
    const [crystal, souls] = [addDistant('crystal'), addDistant('soul_essence')];
    if (!crystal || !souls) return null;
    distantDeposits.crystal = crystal;
    distantDeposits.soul_essence = souls;
    for (const resource of KINDS[kind].doubled) {
      const more = addDistant(resource, true);
      if (!more) return null;
      distantDeposits[resource] = [...distantDeposits[resource], ...more];
    }
  } else {
    const middle = deadSite ?? findDeadSite();
    if (!middle) return null;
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
    grid: gridOf(radius === null ? 'square' : 'round'),
    start: { x: CENTRE, y: CENTRE },
    radius: radius ?? SIZE / 2,
    character,
    kind,
    scars: scarsOf(salted(Salt.scars), KINDS[kind].scars),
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

/** Where a starting deposit lies on a round planet. The first ore stays near, where it is in view. */
function startSite(seed: number, side: number, first: boolean) {
  const roll = (salt: number, least: number, most: number) =>
    least + (hash(hash(seed, salt, 0), side, 0) % (most - least + 1));
  return first
    ? { out: roll(Salt.out, 17, 20), aside: roll(Salt.aside, 1, 6) }
    : { out: roll(Salt.out, 18, 27), aside: roll(Salt.aside, -9, 9) };
}

/** Patches of old corruption, anywhere on a planet but near its centre and its edge. */
function scarsOf(seed: number, count: number): Scar[] {
  const scars: Scar[] = [];
  for (let roll = 0; scars.length < count; roll++) {
    const tiles = SCAR.least + (hash(seed, roll, 2) % (SCAR.most - SCAR.least + 1));
    const [x, y] = [2 * (hash(seed, roll, 0) % SIZE), 2 * (hash(seed, roll, 1) % SIZE) + 1];
    const isApart = (toX: number, toY: number, least: number) =>
      (x - toX) ** 2 + (y - toY) ** 2 >= (2 * least) ** 2;
    if (!isApart(SIZE, SIZE, SCAR_FROM_CENTRE + tiles) || isApart(SIZE, SIZE, RADIUS - tiles))
      continue;
    // Later ones may lie closer together, so that there is always an end to it.
    const apart = Math.max(SCARS_APART - Math.floor(roll / 100), 0);
    if (scars.every((scar) => isApart(scar.x, scar.y, apart))) scars.push({ x, y, tiles });
  }
  return scars;
}

const squareDistance = (a: Tile, b: Tile) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/** Quarter turns around the centre, clockwise as seen on the screen. */
function turned({ x, y }: Tile, quarters: number): { x: number; y: number } {
  let tile = { x, y };
  for (let i = 0; i < quarters % SIDES; i++) tile = { x: -tile.y, y: tile.x };
  return tile;
}

/**
 * Where the dead Engine lies: anywhere at that distance that can be reached over land and takes
 * nothing from the given deposits. Without any given, it takes a worse place rather than none.
 */
function deadEngineSite(
  terrain: Uint8Array,
  seed: number,
  keepClearOf: readonly Tile[] | null,
): Tile | null {
  const reachable = landFromCentre(terrain);
  const { near, far } = DEAD_ENGINE_DISTANCE;
  const apart = STILL_IRON_CLEARING + MOST_START_RADIUS;
  const isFree = (centreX: number, centreY: number) => {
    if (keepClearOf?.some((tile) => squareDistance(tile, { x: centreX, y: centreY }) <= apart))
      return false;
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
  const free = places.filter(({ x, y }) => isFree(x, y));
  const chosen =
    free.length > 0 || keepClearOf ? free : places.filter(({ x, y }) => reachable[y * SIZE + x]);
  return chosen[hash(seed, 0, 0) % chosen.length] ?? null;
}

/** Takes other deposits away that would touch the Still Iron. */
function clear(deposits: Uint8Array, { x: centreX, y: centreY }: Tile): void {
  const reach = STILL_IRON_CLEARING;
  for (let y = centreY - reach; y <= centreY + reach; y++)
    for (let x = centreX - reach; x <= centreX + reach; x++) deposits[y * SIZE + x] = 0;
}

/** Two places on opposite sides, on free ground that can be reached over land. */
function distantSites(
  terrain: Uint8Array,
  deposits: Uint8Array,
  seed: number,
  { near, far }: { near: number; far: number },
): Tile[] | null {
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
  return null;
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
    if (reached[tile] || (terrain[tile] ?? 0) >= LAVA) continue;
    reached[tile] = 1;
    const x = tile % SIZE;
    if (x > 0) open.push(tile - 1);
    if (x < SIZE - 1) open.push(tile + 1);
    if (tile >= SIZE) open.push(tile - SIZE);
    if (tile < SIZE * (SIZE - 1)) open.push(tile + SIZE);
  }
  return reached;
}
