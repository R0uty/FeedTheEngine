import { firstOre } from '../data/engine';
import { CORRUPTION_NEAR, howFar, LANDING, ROOM } from '../data/landing';
import { BASIC_DEPOSITS, type BasicDeposit } from '../data/resources';
import type { Tile } from '../shared/building';
import type { LandingProblem } from '../shared/hud';
import type { Verdict } from '../shared/planet';
import type { BeltPlanet } from './belt';
import { gridOf, squaredDistance } from './grid';
import { hash } from './noise';
import { tilesOf, type OreField } from './oreField';
import {
  CORE_SIZE,
  coreOffset,
  FIRST_ORE,
  oreOffset,
  OTHER_ORE,
  SIDES,
  type StartRange,
} from './start';

// The only judge of places. The generator, the landing screen and the simulation all ask here.

const GRID = gridOf('belt');
const ENGINE_SIZE = 8;
/** No first ore reaches a crystal field or a mass grave whose middle is further away. */
export const LOST_WITHIN = 40;

/** Every fourth tile in both directions, without the rows where nobody can land. */
const STEP = 4;
const SAMPLE: readonly Tile[] = Array.from(
  { length: (GRID.width / STEP) * (GRID.height / STEP) },
  (_, i) => ({
    x: STEP / 2 + STEP * (i % (GRID.width / STEP)),
    y: STEP / 2 + STEP * Math.floor(i / (GRID.width / STEP)),
  }),
).filter(({ y }) => isInRows(y));
/** `ofBelt`: how many there are with the other rows. The share of allowed places is one of these. */
export const LANDING_SAMPLE = {
  places: SAMPLE,
  ofBelt: (GRID.width / STEP) * (GRID.height / STEP),
} as const;

function isInRows(y: number): boolean {
  return y >= LANDING.rows.first && y <= LANDING.rows.last;
}

/** Differ from all others. */
const Salt = { side: 80, first: 81, other: 82 };

const FIRST_INDEX = BASIC_DEPOSITS.indexOf(firstOre());
const SIDE_NUMBERS = Array.from({ length: SIDES }, (_, side) => side);

/** From the start to all places where the middle of a first ore may lie, for each side. */
const offsets = ({ out, aside }: StartRange): Tile[][] =>
  SIDE_NUMBERS.map((side) => {
    const all: Tile[] = [];
    for (let far = out[0]; far <= out[1]; far++)
      for (let along = aside[0]; along <= aside[1]; along++) all.push(oreOffset(side, far, along));
    return all;
  });
const FIRST_OFFSETS = offsets(FIRST_ORE);
const OTHER_OFFSETS = offsets(OTHER_ORE);

/** What a place is like, in distances to the nearest field that can be reached, squared. */
interface Place {
  crystal: number;
  graves: number;
  isCorrupted: boolean;
  /** Whether the landing takes any of the crystal or the mass graves in reach. */
  losesOre: boolean;
}

/** Whether the Engine can land with its middle there, and what is told about the place. */
export function judge(planet: BeltPlanet, at: Tile): Verdict {
  const place = examine(planet, at);
  if (typeof place === 'string') return { ok: false, reason: place };
  return {
    ok: true,
    crystal: howFar(place.crystal),
    graves: howFar(place.graves),
    room: roomAt(planet, at),
    corruption: place.isCorrupted ? 'near' : 'none',
  };
}

/** A good place: both kinds of field near, none of them under the landing, room, and old corruption near. */
export function choosePlace(planet: BeltPlanet): Tile {
  let best = { at: { x: 0, y: GRID.height / 2 }, faults: Infinity, distance: Infinity };
  for (const at of SAMPLE) {
    const place = examine(planet, at);
    if (typeof place === 'string') continue;
    const distance = Math.sqrt(place.crystal) + Math.sqrt(place.graves);
    // If no place has everything, it gives up old corruption first, then ore, then room.
    const isVeryFar = [place.crystal, place.graves].some((far) => howFar(far) === 'very_far');
    let faults = (isVeryFar ? 8 : 0) + (place.losesOre ? 2 : 0) + (place.isCorrupted ? 0 : 1);
    const isBetter = () =>
      faults < best.faults || (faults === best.faults && distance < best.distance);
    // Room takes longest to work out, so only where it can matter.
    if (isBetter() && roomAt(planet, at) === 'tight') faults += 4;
    if (isBetter()) best = { at, faults, distance };
  }
  return best.at;
}

/**
 * How many places of the sample are allowed. With `needed`, it stops as soon as there are so many, or
 * there cannot be any more.
 */
export function countAllowed(planet: BeltPlanet, needed?: number): number {
  let allowed = 0;
  for (const [i, at] of SAMPLE.entries()) {
    if (needed !== undefined && (allowed >= needed || allowed + SAMPLE.length - i < needed)) break;
    if (typeof examine(planet, at) !== 'string') allowed++;
  }
  return allowed;
}

function examine(planet: BeltPlanet, at: Tile): Place | LandingProblem {
  if (!isInRows(at.y)) return 'near_pole';
  const corner = { x: at.x - ENGINE_SIZE / 2, y: at.y - ENGINE_SIZE / 2 };
  const here = landAt(planet, at);
  if (!isLand(planet, corner, ENGINE_SIZE, here)) return 'lava';
  let toScar = Infinity;
  for (const scar of planet.scars)
    toScar = Math.min(toScar, squaredDistance(GRID, { x: 2 * at.x, y: 2 * at.y }, scar, 2));
  if (toScar < (2 * LANDING.fromScar) ** 2) return 'old_corruption';
  const inReach = deepInReach(planet, at);
  if (!hasFields(inReach)) return 'cut_off';
  const start = firstOres(planet, at);
  if (!start.isWhole) return 'no_room';
  const { left, losesOre } = fieldsThatCount(planet, at, start, inReach);
  if (!hasFields(left)) return 'cut_off';
  const nearest = (item: OreField['item']) =>
    Math.min(
      ...left
        .filter((field) => field.item === item)
        .map((field) => squaredDistance(GRID, at, field)),
    );
  return {
    crystal: nearest('crystal'),
    graves: nearest('soul_essence'),
    isCorrupted: toScar <= (2 * CORRUPTION_NEAR) ** 2,
    losesOre,
  };
}

/** The crystal fields and mass graves on the land of a place. */
function deepInReach(planet: BeltPlanet, at: Tile): OreField[] {
  const here = landAt(planet, at);
  return planet.fields.filter((field) => isDeep(field) && landAt(planet, field) === here);
}

/** Those of them of which a landing there leaves enough. */
export function fieldsThatCount(
  planet: BeltPlanet,
  at: Tile,
  start: FirstOres = firstOres(planet, at),
  inReach: readonly OreField[] = deepInReach(planet, at),
): { left: OreField[]; losesOre: boolean } {
  let losesOre = false;
  const left = inReach.filter((field) => {
    if (squaredDistance(GRID, at, field) > LOST_WITHIN ** 2) return true;
    const { isEnough, isWhole } = whatIsLeft(planet, at, start, field);
    losesOre ||= !isWhole;
    return isEnough;
  });
  return { left, losesOre };
}

const isDeep = ({ item }: OreField) => item === 'crystal' || item === 'soul_essence';

const hasFields = (fields: readonly OreField[]) =>
  (['crystal', 'soul_essence'] as const).every(
    (item) => fields.filter((field) => field.item === item).length >= LANDING.fields,
  );

/**
 * What the landing leaves of a crystal field or a mass grave. All that lies under the Engine, the Core
 * or a first ore is lost.
 */
export function whatIsLeft(
  planet: BeltPlanet,
  at: Tile,
  { core, sites }: FirstOres,
  field: OreField,
) {
  const engine = { x: at.x - ENGINE_SIZE / 2, y: at.y - ENGINE_SIZE / 2 };
  const isUnder = (corner: Tile, size: number, { x, y }: Tile) => {
    const [east, south] = [GRID.across(corner.x, x), y - corner.y];
    return east >= 0 && east < size && south >= 0 && south < size;
  };
  const ores = Object.values(sites);
  const all = tilesOf(field, planet.ragged);
  const tiles = all.filter((key) => {
    const tile = { x: key % GRID.width, y: Math.floor(key / GRID.width) };
    if (isUnder(engine, ENGINE_SIZE, tile) || isUnder(core, CORE_SIZE, tile)) return false;
    const reach = planet.startRadius ** 2 * (planet.ragged[key] ?? 0);
    return ores.every((site) => squaredDistance(GRID, site, tile) > reach);
  });
  return {
    /** Their keys. */
    tiles,
    /** Whether it still counts. */
    isEnough: tiles.length >= LANDING.oreLeft * all.length,
    isWhole: tiles.length === all.length,
  };
}

/** Where the Core and the first four ores go. */
interface FirstOres {
  /** North-west tile. */
  core: Tile;
  /** Without those that have no room. */
  sites: Partial<Record<BasicDeposit, Tile>>;
  /** Whether everything has room. */
  isWhole: boolean;
}

/** One ore on each side, and the Core on that of the very first. The seed decides where it can. */
export function firstOres(planet: BeltPlanet, at: Tile): FirstOres {
  const here = landAt(planet, at);
  const find = (all: Tile[][], side: number, salt: number): Tile | undefined => {
    const places = all[side] ?? [];
    const from = hash(planet.seed, salt, side) % places.length;
    for (let i = 0; i < places.length; i++) {
      const offset = places[(from + i) % places.length];
      if (!offset) continue;
      const site = { x: GRID.column(at.x + offset.x), y: at.y + offset.y };
      if (here && landOfOre(planet, site) === here) return site;
    }
    return undefined;
  };
  const others = SIDE_NUMBERS.map((side) => find(OTHER_OFFSETS, side, Salt.other));

  let best: FirstOres | null = null;
  let most = -1;
  const from = hash(planet.seed, Salt.side, 0);
  for (const i of SIDE_NUMBERS) {
    const side = (from + i) % SIDES;
    const offset = coreOffset(side);
    const core = { x: GRID.column(at.x + offset.x), y: at.y + offset.y };
    const hasCore = isLand(planet, core, CORE_SIZE, here);
    const sites: FirstOres['sites'] = {};
    BASIC_DEPOSITS.forEach((item, index) => {
      const own = (side + index - FIRST_INDEX + SIDES) % SIDES;
      const site = index === FIRST_INDEX ? find(FIRST_OFFSETS, own, Salt.first) : others[own];
      if (site) sites[item] = site;
    });
    const found = Object.keys(sites).length;
    const isWhole = hasCore && found === BASIC_DEPOSITS.length;
    // Without a Core on firm ground there is no game at all.
    const worth = found + (hasCore ? BASIC_DEPOSITS.length + 1 : 0);
    if (worth > most) [best, most] = [{ core, sites, isWhole }, worth];
    if (isWhole) break;
  }
  if (!best) throw new Error('There is always a side');
  return best;
}

/** Which land a first ore would lie on with its middle there, or 0 if it does not fit. */
function landOfOre(planet: BeltPlanet, middle: Tile): number {
  const key = GRID.key(middle.x, middle.y);
  if (key < 0) return 0;
  const known = planet.oreLand[key] ?? -1;
  if (known >= 0) return known;
  // Neighbouring places ask about the same tiles.
  return (planet.oreLand[key] = findLandOfOre(planet, middle));
}

function findLandOfOre(planet: BeltPlanet, { x, y }: Tile): number {
  const { land, ragged, startRadius: radius } = planet;
  const here = landAt(planet, { x, y });
  if (!here) return 0;
  let [tiles, good] = [0, 0];
  for (let dy = -radius; dy <= radius; dy++)
    for (let dx = -radius; dx <= radius; dx++) {
      const key = GRID.key(x + dx, y + dy);
      if (dx ** 2 + dy ** 2 > radius ** 2 * (ragged[key] ?? 1)) continue;
      tiles++;
      if (land[key] === here) good++;
    }
  return good >= LANDING.oreOnLand * tiles ? here : 0;
}

const landAt = ({ land }: BeltPlanet, { x, y }: Tile): number => land[GRID.key(x, y)] ?? 0;

/** Whether a square of tiles lies on that piece of land. */
function isLand(planet: BeltPlanet, corner: Tile, size: number, land: number): boolean {
  for (let y = corner.y; y < corner.y + size; y++)
    for (let x = corner.x; x < corner.x + size; x++)
      if (!land || landAt(planet, { x, y }) !== land) return false;
  return true;
}

/** Beyond the edge of the belt there is no land. */
function roomAt({ land }: BeltPlanet, at: Tile): 'open' | 'some_lava' | 'tight' {
  const { reach, open, someLava } = ROOM;
  const { width, height } = GRID;
  const middle = GRID.column(at.x);
  let [tiles, firm] = [0, 0];
  for (let dy = -reach; dy <= reach; dy++) {
    const y = at.y + dy;
    const isOnBelt = y >= 0 && y < height;
    for (let dx = -reach; dx <= reach; dx++) {
      if (dx * dx + dy * dy > reach * reach) continue;
      tiles++;
      if (!isOnBelt) continue;
      // `GRID.key` does the same, but this loop looks at 3,209 tiles for each place.
      const x = middle + dx;
      if (land[y * width + (x < 0 ? x + width : x >= width ? x - width : x)]) firm++;
    }
  }
  if (firm >= open * tiles) return 'open';
  return firm >= someLava * tiles ? 'some_lava' : 'tight';
}
