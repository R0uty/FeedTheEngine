import type { Tile } from './building';
import type { LandingProblem } from './hud';
import type { RuleSet } from './journey';

/** Where the player can build. The first one is where every game starts. */
export const PLANET_IDS = ['home', 'frozen'] as const;
export type PlanetId = (typeof PLANET_IDS)[number];

/**
 * The first maps were square and all alike, later ones round. Games begun on one keep it. New games
 * have a belt, which runs around the planet and meets itself: src/world/grid.ts.
 */
export const MAP_KINDS = ['square', 'round', 'belt'] as const;
export type MapKind = (typeof MAP_KINDS)[number];

/** What a planet of a journey is good for, and what it costs: src/data/kinds.ts. */
export const PLANET_KINDS = ['ordinary', 'rich', 'crystal', 'burial', 'quiet', 'scarred'] as const;
export type PlanetKind = (typeof PLANET_KINDS)[number];

/** A planet that the player can choose. */
export interface SystemPlanet {
  /** Its map follows from it. */
  seed: number;
  name: string;
  kind: PlanetKind;
  look: Look;
  isGone: boolean;
}

export interface StarSystem {
  /** The same number always gives the same system. */
  number: number;
  /** From the star outwards. */
  planets: SystemPlanet[];
}

/** All that is needed to make the maps of a game again. */
export interface Ground {
  seed: number;
  map: MapKind;
  /** Where the Engine lands. Only a belt has such a place, and needs it. */
  at?: Tile;
  /** Of a new journey: the system, and which of its planets has that seed. */
  from?: { system: StarSystem; planet: number };
  /** Of a new game. Linked unless said otherwise. */
  rules?: RuleSet;
}

/** The numbers of round planets, and of the systems that a player can get or type in. */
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

/** How far it is to a field. The limits are in src/data/landing.ts. */
export type HowFar = 'in_sight' | 'near' | 'far' | 'very_far';

/** What the player is told about a place to land. It never says where anything lies. */
export type Verdict =
  | { ok: false; reason: LandingProblem }
  | {
      ok: true;
      /** The nearest field that can be reached over land. */
      crystal: HowFar;
      graves: HowFar;
      room: 'open' | 'some_lava' | 'tight';
      corruption: 'none' | 'near';
    };

/** What burns in the middle of a system. Only a look. */
export const STARS = ['ember', 'pale', 'cold'] as const;
export type Star = (typeof STARS)[number];

/** A planet seen from its orbit, on which the player looks for a place to land. */
export interface Approaching {
  /** Whether the Engine can land with its middle there, and what is told about the place. */
  judge(at: Tile): Verdict;
  /** Puts the marker on a good place and turns the planet until that can be seen. It marks nothing. */
  choose(): Tile;
  /** Shows which place the player has decided on. */
  mark(at: Tile | null): void;
  /** Called with the tile under the marker, which follows the pointer or the keys. `null` if there is none. */
  onPoint: ((at: Tile | null) => void) | null;
  onClick: ((at: Tile) => void) | null;
  /** Whether the planet is on the screen. It is not while the browser keeps its graphics context. */
  readonly isSeen: boolean;
  /** Called when that changes. */
  onSeen: (() => void) | null;
  /** The marker goes by so many tiles, and the planet turns along. */
  move(dx: number, dy: number): void;
  /** Takes everything away again. */
  stop(): void;
}

/** What the star map asks. Wired in `src/app`, as the interface knows neither the maps nor the renderer. */
export interface Sky {
  /** The system with a number from `PLANET_NUMBERS`. */
  system(number: number): StarSystem;
  star(system: number): Star;
  character(planet: SystemPlanet): Character;
  /**
   * Draws a planet from its real map, soon. Returns what ends that, to be called once the canvas is not
   * shown any more.
   */
  draw(canvas: HTMLCanvasElement, planet: SystemPlanet, map: 'belt' | 'round'): () => void;
  /** Shows a planet in an element of the page, to choose a place on it. */
  approach(element: HTMLElement, planet: SystemPlanet): Approaching;
}
