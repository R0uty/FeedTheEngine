/** Machines that need no power but must be fed, and corrupt the ground. */
export const DEMON_TYPES = ['maw', 'demon_forge'] as const;
export type DemonType = (typeof DEMON_TYPES)[number];

/** Buildings that craft by a recipe. */
export const MACHINE_TYPES = [
  'extractor',
  'furnace',
  'assembler',
  'arc_furnace',
  'deep_extractor',
  'soul_forge',
  ...DEMON_TYPES,
] as const;
export type MachineType = (typeof MACHINE_TYPES)[number];

/** Each has its own generators, poles and networks. */
export const POWER_KINDS = ['normal', 'infernal'] as const;
export type PowerKind = (typeof POWER_KINDS)[number];

export const GENERATOR_TYPES = ['generator', 'infernal_generator'] as const;
export type GeneratorType = (typeof GENERATOR_TYPES)[number];

export const POLE_TYPES = ['power_pole', 'infernal_pole'] as const;
export type PoleType = (typeof POLE_TYPES)[number];

/** Buildings of one tile that carry items. They can replace each other. */
export const TRANSPORT_TYPES = ['conveyor', 'splitter', 'junction'] as const;
export type TransportType = (typeof TRANSPORT_TYPES)[number];

/** What the player can build, in the order of `BUILD_KEYS`. */
export const BUILDABLE_TYPES = [
  'conveyor',
  'extractor',
  'furnace',
  'assembler',
  'arc_furnace',
  'splitter',
  'junction',
  'storage',
  'generator',
  'power_pole',
  'deep_extractor',
  'soul_forge',
  'infernal_generator',
  'infernal_pole',
  'maw',
  'demon_forge',
  'ward',
  'barge_pad',
  'heater',
  'gate',
  'research_lab',
] as const;
export type BuildableType = (typeof BUILDABLE_TYPES)[number];

/** The key that chooses each of the buildable types. */
// prettier-ignore
export const BUILD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'E', 'F', 'G', 'T', 'V', 'B', 'N', 'C', 'H', 'L', 'K'] as const;

export const BUILDING_TYPES = [...BUILDABLE_TYPES, 'engine', 'core', 'dead_engine'] as const;
export type BuildingType = (typeof BUILDING_TYPES)[number];

export function isMachineType(type: BuildingType): type is MachineType {
  return (MACHINE_TYPES as readonly string[]).includes(type);
}

/** Whether it works on something: a machine on a recipe, a Lab on records. Such buildings can be switched. */
export function isWorkerType(type: BuildingType): type is MachineType | 'research_lab' {
  return type === 'research_lab' || isMachineType(type);
}

export function isDemonType(type: BuildingType): type is DemonType {
  return (DEMON_TYPES as readonly string[]).includes(type);
}

export function isGeneratorType(type: BuildingType): type is GeneratorType {
  return (GENERATOR_TYPES as readonly string[]).includes(type);
}

export function isPoleType(type: BuildingType): type is PoleType {
  return (POLE_TYPES as readonly string[]).includes(type);
}

export function isTransportType(type: BuildingType): type is TransportType {
  return (TRANSPORT_TYPES as readonly string[]).includes(type);
}

export function isBuildableType(type: BuildingType): type is BuildableType {
  return (BUILDABLE_TYPES as readonly string[]).includes(type);
}

/** Quarter turns clockwise. 0 means the output faces east. */
export type Rotation = 0 | 1 | 2 | 3;

export interface Tile {
  readonly x: number;
  readonly y: number;
}

/** A building at a position. `x` and `y` are the north-west tile of its footprint. */
export interface Located<T extends BuildingType = BuildingType> extends Tile {
  readonly type: T;
  readonly rotation: Rotation;
}

/** A building the player wants to place. */
export type Placement = Located<BuildableType>;

export interface PlacedBuilding extends Located {
  readonly id: number;
}

export type PlacementProblem =
  | 'locked'
  /** The building is open, but not what lies in the ground. */
  | 'locked_deposit'
  | 'out_of_bounds'
  /** Nobody has been near it, so nobody knows what is there. */
  | 'unseen'
  | 'lava'
  | 'chasm'
  /** It has a use only on another planet. */
  | 'wrong_planet'
  | 'occupied'
  | 'needs_deposit'
  /** Some of its ground is clean. */
  | 'needs_corruption'
  /** There is one on this planet already. */
  | 'only_one'
  | 'cannot_afford';
