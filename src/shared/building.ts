/** What the player can build, in the order of the build bar. */
export const BUILDABLE_TYPES = ['conveyor', 'extractor', 'furnace'] as const;
export type BuildableType = (typeof BUILDABLE_TYPES)[number];

export const BUILDING_TYPES = [...BUILDABLE_TYPES, 'engine'] as const;
export type BuildingType = (typeof BUILDING_TYPES)[number];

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
  | 'out_of_bounds'
  | 'lava'
  | 'occupied'
  | 'needs_deposit'
  /** A deposit that no extractor can work yet. */
  | 'deposit_unusable';
