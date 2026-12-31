import {
  LOOKS,
  ORE_KINDS,
  TERRAIN_KINDS,
  type Character,
  type Look,
  type OreKind,
  type PlanetId,
  type TerrainKind,
} from '../shared/planet';
import { hash } from './noise';

/** What the generator does with the noise. `level` is where lava or rock begins: lower is more. */
export interface Rules {
  readonly lava: { scale: number; level: number };
  readonly rock: { scale: number; level: number };
  /** No lava this close to the centre, where the player starts. */
  readonly safeRadius: number;
  /** Scattered deposits: at most one for each cell of the map, and how far from the cell's edge. */
  readonly deposits: { chance: number; margin: number; least: number; most: number };
  readonly startRadius: number;
}

export const SQUARE: Rules = {
  lava: { scale: 20, level: 0.74 },
  rock: { scale: 9, level: 0.62 },
  safeRadius: 40,
  deposits: { chance: 0.6, margin: 8, least: 3, most: 6 },
  startRadius: 4,
};

const TERRAIN: Readonly<Record<TerrainKind, Pick<Rules, 'lava' | 'rock'>>> = {
  plains: { lava: { scale: 24, level: 0.78 }, rock: { scale: 14, level: 0.74 } },
  seas: { lava: { scale: 36, level: 0.6 }, rock: { scale: 10, level: 0.62 } },
  highlands: { lava: { scale: 22, level: 0.88 }, rock: { scale: 24, level: 0.42 } },
  pools: { lava: { scale: 12, level: 0.75 }, rock: { scale: 8, level: 0.64 } },
};

/** On a belt, 384 tiles around, which every scale divides. Apart, so that round planets stay as they are. */
const BELT_TERRAIN: typeof TERRAIN = {
  plains: { lava: { scale: 24, level: 0.78 }, rock: { scale: 12, level: 0.74 } },
  seas: { lava: { scale: 32, level: 0.6 }, rock: { scale: 8, level: 0.62 } },
  highlands: { lava: { scale: 24, level: 0.88 }, rock: { scale: 24, level: 0.42 } },
  pools: { lava: { scale: 12, level: 0.75 }, rock: { scale: 8, level: 0.64 } },
};

const ORE: Readonly<Record<OreKind, Pick<Rules, 'deposits' | 'startRadius'>>> = {
  even: { deposits: { chance: 0.7, margin: 8, least: 4, most: 6 }, startRadius: 4 },
  large: { deposits: { chance: 0.5, margin: 12, least: 7, most: 10 }, startRadius: 5 },
  scattered: { deposits: { chance: 0.95, margin: 7, least: 4, most: 4 }, startRadius: 4 },
};

export function characterOf(seed: number, planet: PlanetId): Character {
  const salt = planet === 'home' ? 20 : 21;
  return {
    terrain: TERRAIN_KINDS[hash(seed, salt, 0) % TERRAIN_KINDS.length] ?? 'plains',
    ore: ORE_KINDS[hash(seed, salt, 1) % ORE_KINDS.length] ?? 'even',
  };
}

/** The look of a new game on a round planet. Later it is read from the state, as this may change. */
export const lookOf = (seed: number): Look => LOOKS[hash(seed, 22, 0) % LOOKS.length] ?? 'cinder';

/** `attempt` counts how often lava cut something off that is needed. Each time there is less. */
export function rulesOf({ terrain, ore }: Character, attempt: number): Rules {
  const { lava, rock } = TERRAIN[terrain];
  return {
    lava: { ...lava, level: lava.level + attempt * 0.03 },
    rock,
    safeRadius: 38,
    ...ORE[ore],
  };
}

/** Each amount of lava gets two tries, with other places for ore and old corruption. */
export function beltRulesOf(
  { terrain, ore }: Character,
  attempt: number,
): Omit<Rules, 'safeRadius'> {
  const { lava, rock } = BELT_TERRAIN[terrain];
  return {
    lava: { ...lava, level: lava.level + Math.floor(attempt / 2) * 0.03 },
    rock,
    ...ORE[ore],
  };
}
