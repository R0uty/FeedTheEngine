import type { Tile } from '../shared/building';
import {
  PLANET_KINDS,
  PLANET_NUMBERS,
  STARS,
  type Ground,
  type Look,
  type Star,
  type StarSystem,
} from '../shared/planet';
import { lookOf } from './character';
import { hash } from './noise';

/** Differ from the salts of the maps and of `character.ts`. */
const Salt = { seed: 40, kind: 41, name: 42, star: 43, next: 30 };

const NAMES = [
  'Ashfall',
  'Barrow',
  'Brack',
  'Calder',
  'Cairn',
  'Cinder',
  'Corvane',
  'Dross',
  'Dunmere',
  'Fallow',
  'Garrow',
  'Gault',
  'Harrow',
  'Hollin',
  'Kesh',
  'Lorn',
  'Marrow',
  'Mourne',
  'Ossery',
  'Pall',
  'Quern',
  'Scoria',
  'Sallow',
  'Skarn',
  'Sorrel',
  'Tallow',
  'Tarn',
  'Thole',
  'Umber',
  'Vesper',
  'Wane',
  'Yarrow',
] as const;

/** What burns in the middle of a system. Only a look. */
export const starOf = (system: number): Star =>
  STARS[hash(system, Salt.star, 0) % STARS.length] ?? 'ember';

const numberFrom = (roll: number): number => {
  const { least, most } = PLANET_NUMBERS;
  return least + (roll % (most - least + 1));
};

/** Another planet number that follows from one. Never the same. */
export function nextNumber(seed: number): number {
  const next = numberFrom(hash(seed, Salt.next, 0));
  if (next !== seed) return next;
  return next === PLANET_NUMBERS.most ? PLANET_NUMBERS.least : next + 1;
}

/** The same, but none of those that there are. */
function newNumber(first: number, used: readonly number[]): number {
  let seed = first;
  while (used.includes(seed)) seed = nextNumber(seed);
  return seed;
}

/** In an order that follows from the number. */
function shuffled<T>(all: readonly T[], number: number, salt: number): T[] {
  const rest = [...all];
  return all.flatMap((_, i) => rest.splice(hash(number, salt, i) % rest.length, 1));
}

/** One planet of every kind, each with a map and a name of its own. */
export function makeSystem(number: number): StarSystem {
  const names = shuffled(NAMES, number, Salt.name);
  const planets: StarSystem['planets'] = [];
  shuffled(PLANET_KINDS, number, Salt.kind).forEach((kind, i) => {
    const used = planets.map((planet) => planet.seed);
    const seed = newNumber(numberFrom(hash(number, Salt.seed, i)), used);
    planets.push({ seed, name: names[i] ?? '', kind, look: lookOf(seed), isGone: false });
  });
  return { number, planets };
}

/**
 * For a journey that began before there were systems, or without one: that planet comes first and is
 * an ordinary one. On the second planet of such a journey, the first one is gone.
 */
export function systemAround(seed: number, look: Look, place = 0): StarSystem {
  const own = place === 0 ? 'Cinder' : 'Barrow';
  const names = shuffled(
    NAMES.filter((name) => name !== 'Cinder' && name !== 'Barrow'),
    seed,
    Salt.name,
  );
  const planets: StarSystem['planets'] = [
    { seed, name: own, kind: 'ordinary', look, isGone: false },
  ];
  (['quiet', 'rich', 'crystal', 'burial', 'scarred'] as const).forEach((kind, i) => {
    const used = planets.map((planet) => planet.seed);
    const next = newNumber(nextNumber(used.at(-1) ?? seed), used);
    const isGone = i < place;
    const name = isGone ? 'Cinder' : (names[i] ?? '');
    planets.push({ seed: next, name, kind, look: lookOf(next), isGone });
  });
  return { number: seed, planets };
}

/** What a new journey on a planet of a system is made from: on a belt with a place to land, else on a round map. */
export function groundIn(system: StarSystem, planet: number, at?: Tile): Ground {
  const seed = system.planets[planet]?.seed;
  if (seed === undefined) throw new Error('No such planet');
  const journey = { rules: 'journey', from: { system, planet } } as const;
  return at ? { seed, map: 'belt', at, ...journey } : { seed, map: 'round', ...journey };
}
