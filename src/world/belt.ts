import { beltFields, KINDS, SCAR } from '../data/kinds';
import { landingShare } from '../data/landing';
import { BASIC_DEPOSITS, DEPOSIT_RESOURCES, type DepositResource } from '../data/resources';
import type { Tile } from '../shared/building';
import type { Character, PlanetKind } from '../shared/planet';
import { beltRulesOf, characterOf } from './character';
import type { Scar, Terrain, WorldMap } from './generateWorld';
import { gridOf, squaredDistance } from './grid';
import { countAllowed, firstOres, LANDING_SAMPLE } from './landing';
import { hash, hashUnit, periodicNoise } from './noise';
import { START_RADIUS } from './start';

/** A round patch of ore with a ragged edge. */
export interface OreField extends Tile {
  readonly radius: number;
  readonly item: DepositResource;
}

/** What a planet is made of. `landing.test.ts` makes some by hand. */
interface Parts {
  readonly seed: number;
  readonly kind: PlanetKind;
  readonly character: Character;
  readonly scars: readonly Scar[];
  /** For each tile an index into `TERRAINS`. */
  readonly terrain: Uint8Array;
  readonly fields: readonly OreField[];
  /** Of the first four ores. */
  readonly startRadius: number;
}

/** All of a planet that does not depend on where the player lands. */
export interface BeltPlanet extends Omit<Parts, 'terrain'> {
  terrainAt(x: number, y: number): Terrain | null;
  // What follows, and `fields`, is for `landing.ts` and `landOn` only: the player must not learn of it.
  /** Tiles with the same number are connected over land. Lava has 0. */
  readonly land: Uint16Array;
  /** Crystal and mass graves, with one tile more around them. Nothing else may lie there. */
  readonly taken: Uint8Array;
  /** How far the ragged edge of a field reaches on each tile, as a share of its radius, squared. */
  readonly ragged: Float64Array;
  /** What `landOfOre` found out for each tile. -1 where nobody asked yet. */
  readonly oreLand: Int32Array;
}

const GRID = gridOf('belt');
const { width: WIDTH, height: HEIGHT } = GRID;
const TERRAINS = ['ash', 'rock', 'lava'] as const satisfies Terrain[];
const ROCK = 1;
export const LAVA = 2;

/** Rows that are always lava, and rows in which lava is more likely the nearer the edge is. */
const EDGE = 3;
const FRAYED = 9;
const FRAY = 0.5;

/** Of crystal and mass graves. Holds four Deep Extractors. */
const DEEP_RADIUS = 6;
const DEEP_APART = 16;
const DEEP_FROM_EDGE = 12;
const SCARS_APART = 32;
/** The largest patch of old corruption ends where the belt does. */
const SCAR_FROM_EDGE = SCAR.most;

/** At most one basic field lies in each cell. Both numbers divide the belt evenly. */
const CELL = { x: 32, y: 31 };

const TRIES = 32;

/** Differ from those of the flat maps, of `character.ts` and of `system.ts`. */
const Salt = {
  lava: 60,
  rock: 61,
  edge: 62,
  tries: 63,
  chance: 64,
  item: 65,
  x: 66,
  y: 67,
  radius: 68,
  crystal: 69,
  soul_essence: 70,
  scars: 71,
};

const REMEMBERED = 12;
/** The one asked for last comes last. */
const known = new Map<string, BeltPlanet>();

export function makePlanet(seed: number, kind: PlanetKind): BeltPlanet {
  const name = `${kind} ${seed}`;
  const planet = known.get(name) ?? searchPlanet(seed, kind, landingShare(kind));
  known.delete(name);
  known.set(name, planet);
  for (const oldest of known.keys()) {
    if (known.size <= REMEMBERED) break;
    known.delete(oldest);
  }
  return planet;
}

/** The first try on which that share of all places is allowed, or else the best one. */
export function searchPlanet(seed: number, kind: PlanetKind, share: number): BeltPlanet {
  const tryPlanet = planetsOf(seed, kind);
  const needed = Math.ceil(share * LANDING_SAMPLE.ofBelt);
  for (let attempt = 0; attempt < TRIES; attempt++) {
    const planet = tryPlanet(attempt);
    if (countAllowed(planet, needed) >= needed) return planet;
  }
  let best = { planet: tryPlanet(0), allowed: -1 };
  for (let attempt = 0; attempt < TRIES; attempt++) {
    const planet = tryPlanet(attempt);
    const allowed = countAllowed(planet);
    if (allowed > best.allowed) best = { planet, allowed };
  }
  return best.planet;
}

/** What each try gives. All of them share the same noise. */
function planetsOf(seed: number, kind: PlanetKind): (attempt: number) => BeltPlanet {
  const character = characterOf(seed, 'home');
  const { lava, rock } = beltRulesOf(character, 0);
  const [lavaSeed, rockSeed] = [hash(seed, Salt.lava, 0), hash(seed, Salt.rock, 0)];
  const heat = new Float64Array(WIDTH * HEIGHT);
  const ground = new Uint8Array(WIDTH * HEIGHT);
  for (let y = 0; y < HEIGHT; y++) {
    const fromEdge = Math.min(y, HEIGHT - 1 - y);
    const fray = Math.max(1 - fromEdge / FRAYED, 0) * FRAY;
    for (let x = 0; x < WIDTH; x++) {
      heat[y * WIDTH + x] =
        fromEdge < EDGE ? Infinity : periodicNoise(lavaSeed, x, y, lava.scale, WIDTH) + fray;
      if (periodicNoise(rockSeed, x, y, rock.scale, WIDTH) > rock.level)
        ground[y * WIDTH + x] = ROCK;
    }
  }
  const ragged = raggedEdges(seed);

  return (attempt) => {
    const { lava, deposits, startRadius } = beltRulesOf(character, attempt);
    const own = hash(seed, Salt.tries, attempt);
    const deep = deepFields(own, kind);
    const fields = [...deep, ...basicFields(own, deposits, deep)];
    const terrain = ground.map((low, key) => ((heat[key] ?? 0) > lava.level ? LAVA : low));
    for (const field of fields)
      for (const key of tilesOf(field, ragged)) if (terrain[key] === LAVA) terrain[key] = ROCK;
    const scars = scarsOf(hash(own, Salt.scars, 0), KINDS[kind].scars);
    return survey({ seed, kind, character, scars, terrain, fields, startRadius }, ragged);
  };
}

/** Works out what `landing.ts` asks about every place. */
export function survey(
  { terrain, ...parts }: Parts,
  ragged: Float64Array = raggedEdges(parts.seed),
): BeltPlanet {
  const taken = new Uint8Array(WIDTH * HEIGHT);
  for (const { x, y, radius, item } of parts.fields) {
    if (item !== 'crystal' && item !== 'soul_essence') continue;
    const reach = radius + 1;
    for (let dy = -reach; dy <= reach; dy++)
      for (let dx = -reach; dx <= reach; dx++) {
        const key = GRID.key(x + dx, y + dy);
        if (key >= 0 && dx ** 2 + dy ** 2 <= reach ** 2) taken[key] = 1;
      }
  }
  return {
    ...parts,
    land: connected(terrain),
    taken,
    ragged,
    oreLand: new Int32Array(WIDTH * HEIGHT).fill(-1),
    terrainAt: (x, y) => TERRAINS[terrain[GRID.key(x, y)] ?? -1] ?? null,
  };
}

/**
 * Lays the first four ores around the place and leaves out the basic fields that would lie near it.
 * Never fails: where the place is not allowed, first ores without room are left out too.
 */
export function landOn(planet: BeltPlanet, place: Tile): WorldMap {
  const at = { x: GRID.column(place.x), y: place.y };
  const { core, sites } = firstOres(planet, at);
  const deposits = new Uint8Array(WIDTH * HEIGHT); // 0 = none, otherwise resource index + 1
  const lay = (field: OreField) => {
    for (const key of tilesOf(field, planet.ragged))
      if (planet.land[key]) deposits[key] = DEPOSIT_RESOURCES.indexOf(field.item) + 1;
  };
  const middlesOf = (item: DepositResource) =>
    planet.fields.filter((field) => field.item === item).map(({ x, y }) => ({ x, y }));
  const isBasic = (item: DepositResource) => BASIC_DEPOSITS.some((basic) => basic === item);
  for (const field of planet.fields)
    if (!isBasic(field.item) || squaredDistance(GRID, at, field) > START_RADIUS ** 2) lay(field);
  for (const item of BASIC_DEPOSITS) {
    const site = sites[item];
    if (site) lay({ ...site, item, radius: planet.startRadius });
  }
  return {
    planet: 'home',
    grid: GRID,
    start: at,
    radius: WIDTH / 2,
    character: planet.character,
    kind: planet.kind,
    scars: planet.scars,
    engineSite: { x: GRID.column(at.x - 4), y: at.y - 4 },
    coreSite: core,
    padSite: null,
    startDeposits: sites,
    distantDeposits: {
      crystal: middlesOf('crystal'),
      soul_essence: middlesOf('soul_essence'),
      still_iron: [],
    },
    terrainAt: planet.terrainAt,
    depositAt: (x, y) => DEPOSIT_RESOURCES[(deposits[GRID.key(x, y)] ?? 0) - 1] ?? null,
  };
}

function raggedEdges(seed: number): Float64Array {
  const edgeSeed = hash(seed, Salt.edge, 0);
  return Float64Array.from(
    { length: WIDTH * HEIGHT },
    (_, key) => (0.75 + 0.25 * hashUnit(edgeSeed, key % WIDTH, Math.floor(key / WIDTH))) ** 2,
  );
}

/** Those on the belt. */
function tilesOf({ x, y, radius }: Omit<OreField, 'item'>, ragged: Float64Array): number[] {
  const tiles: number[] = [];
  for (let dy = -radius; dy <= radius; dy++)
    for (let dx = -radius; dx <= radius; dx++) {
      const key = GRID.key(x + dx, y + dy);
      if (dx ** 2 + dy ** 2 <= radius ** 2 * (ragged[key] ?? 0)) tiles.push(key);
    }
  return tiles;
}

/** Crystal and mass graves, one of each in every equal part of the ring. */
function deepFields(seed: number, kind: PlanetKind): OreField[] {
  const fields: OreField[] = [];
  for (const item of ['crystal', 'soul_essence'] as const) {
    const count = beltFields(kind, item);
    const part = WIDTH / count;
    const own = hash(seed, Salt[item], 0);
    const turn = hash(own, 0, 0) % WIDTH;
    for (let i = 0; i < count; i++)
      fields.push(
        firstFree(DEEP_APART, fields, (roll) => ({
          // In the middle half of its part, so that no two are close and no gap is long.
          x: GRID.column(turn + part * i + part / 4 + (hash(own, i + 1, 2 * roll) % (part / 2))),
          y: DEEP_FROM_EDGE + (hash(own, i + 1, 2 * roll + 1) % (HEIGHT - 2 * DEEP_FROM_EDGE)),
          radius: DEEP_RADIUS,
          item,
        })),
      );
  }
  return fields;
}

/** Iron, copper, coal and stone, clear of the edges of their cells, so that they never touch. */
function basicFields(
  seed: number,
  { chance, margin, least, most }: ReturnType<typeof beltRulesOf>['deposits'],
  deep: readonly OreField[],
): OreField[] {
  const fields: OreField[] = [];
  for (let cellY = 0; cellY < HEIGHT / CELL.y; cellY++)
    for (let cellX = 0; cellX < WIDTH / CELL.x; cellX++) {
      const roll = (salt: number, range: number) => hash(hash(seed, salt, 0), cellX, cellY) % range;
      if (hashUnit(hash(seed, Salt.chance, 0), cellX, cellY) >= chance) continue;
      const x = cellX * CELL.x + margin + roll(Salt.x, CELL.x - 2 * margin);
      const y = cellY * CELL.y + margin + roll(Salt.y, CELL.y - 2 * margin);
      const radius = least + roll(Salt.radius, most - least + 1);
      const apart = (DEEP_RADIUS + radius + 1) ** 2;
      if (deep.some((field) => squaredDistance(GRID, field, { x, y }) < apart)) continue;
      // The four take turns in a mixed order, so that none is ever missing.
      const count = BASIC_DEPOSITS.length;
      const turn = fields.length % count;
      const first = hash(hash(seed, Salt.item, 0), Math.floor(fields.length / count), 0);
      const step = first % 2 === 0 ? turn : count - turn;
      const item = BASIC_DEPOSITS[((first >>> 1) + step) % count];
      if (item) fields.push({ x, y, radius, item });
    }
  return fields;
}

function scarsOf(seed: number, count: number): Scar[] {
  const scars: Scar[] = [];
  for (let i = 0; i < count; i++)
    scars.push(
      firstFree(
        2 * SCARS_APART,
        scars,
        (roll) => {
          const own = hash(seed, i, roll);
          return {
            x: 2 * (hash(own, 0, 0) % WIDTH),
            y: 2 * (SCAR_FROM_EDGE + (hash(own, 1, 0) % (HEIGHT - 2 * SCAR_FROM_EDGE))) + 1,
            tiles: SCAR.least + (hash(own, 2, 0) % (SCAR.most - SCAR.least + 1)),
          };
        },
        2,
      ),
    );
  return scars;
}

/** The first roll that is far enough from all others. Later ones may lie closer, so it always ends. */
function firstFree<T extends Tile>(
  apart: number,
  others: readonly T[],
  make: (roll: number) => T,
  perTile = 1,
): T {
  for (let roll = 0; ; roll++) {
    const place = make(roll);
    const least = Math.max(apart - Math.floor(roll / 100), 0) ** 2;
    if (others.every((other) => squaredDistance(GRID, other, place, perTile) >= least))
      return place;
  }
}

/** Gives every piece of land a number of its own. */
function connected(terrain: Uint8Array): Uint16Array {
  const land = new Uint16Array(terrain.length);
  const open: number[] = [];
  let pieces = 0;
  const reach = (key: number) => {
    if (key < 0 || land[key] || terrain[key] === LAVA) return;
    land[key] = pieces;
    open.push(key);
  };
  for (let from = 0; from < land.length; from++) {
    if (land[from] || terrain[from] === LAVA) continue;
    pieces++;
    reach(from);
    for (let key = open.pop(); key !== undefined; key = open.pop()) {
      const [x, y] = [key % WIDTH, Math.floor(key / WIDTH)];
      reach(GRID.key(x - 1, y));
      reach(GRID.key(x + 1, y));
      reach(GRID.key(x, y - 1));
      reach(GRID.key(x, y + 1));
    }
  }
  return land;
}
