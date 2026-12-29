import type { RuleSet } from './journey';

/** Where the player can build. The first one is where every game starts. */
export const PLANET_IDS = ['home', 'frozen'] as const;
export type PlanetId = (typeof PLANET_IDS)[number];

/** The first maps were square and all alike. Games begun on one keep it. New games are round. */
export const MAP_KINDS = ['square', 'round'] as const;
export type MapKind = (typeof MAP_KINDS)[number];

/** All that is needed to make the maps of a game again. */
export interface Ground {
  seed: number;
  map: MapKind;
  /** Of a new game. Linked unless said otherwise. */
  rules?: RuleSet;
}

/** The numbers of round planets that a player can get or type in. */
export const PLANET_NUMBERS = { least: 1, most: 999_999 } as const;

/** Mostly low ground; much lava; much rock and hardly any lava; many small pools of lava. */
export const TERRAIN_KINDS = ['plains', 'seas', 'highlands', 'pools'] as const;
export type TerrainKind = (typeof TERRAIN_KINDS)[number];

/**
 * What the ground of the first planet looks like: ash and lava, or moss and water. It changes nothing
 * else. Games keep the look they began with, so more can be added here.
 */
export const LOOKS = ['cinder', 'green'] as const;
export type Look = (typeof LOOKS)[number];

/** Of middling size; few but large; many but small. */
export const ORE_KINDS = ['even', 'large', 'scattered'] as const;
export type OreKind = (typeof ORE_KINDS)[number];

/** What makes one planet differ from another. Rime has chasms where Cinder has lava. */
export interface Character {
  readonly terrain: TerrainKind;
  readonly ore: OreKind;
}
