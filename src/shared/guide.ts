import type { BuildingType, GeneratorType, PowerKind, Tile } from './building';
import type { ItemId } from './items';
import type { PlanetId } from './planet';

export const DIRECTIONS = [
  'east',
  'south-east',
  'south',
  'south-west',
  'west',
  'north-west',
  'north',
  'north-east',
] as const;
export type Direction = (typeof DIRECTIONS)[number];

/** What the Core has to pay for. */
export type Purpose = BuildingType | 'landing';

/** How to get from one tile to another. */
export function directionTo(from: Tile, to: Tile): { distance: number; direction: Direction } {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const eighth = Math.round((Math.atan2(dy, dx) * 4) / Math.PI);
  return {
    distance: Math.round(Math.hypot(dx, dy)),
    direction: DIRECTIONS[(eighth + 8) % 8] ?? DIRECTIONS[0],
  };
}

/** What the player may know about something that was not found yet. */
export interface Clue {
  /** The building nearest to where the way over land leaves the ground in sight. */
  from: {
    type: BuildingType;
    at: Tile;
    /** From the Engine, or from the Core where there is none, so that a person can find it. */
    distance: number;
    direction: Direction;
  };
  /** From there to that place. */
  direction: Direction;
  isFar: boolean;
  /** Whether some of it is in sight, but without room. */
  glimpsed: boolean;
}

/** The next useful thing to do, on the home planet unless said otherwise. */
export type GuideStep = Step & { on?: Exclude<PlanetId, 'home'> };

/** The words for it are up to the UI. */
type Step =
  /** Place the building on a deposit. The way there is counted from the Engine. */
  | {
      kind: 'extract';
      building: BuildingType;
      item: ItemId;
      distance: number;
      direction: Direction;
    }
  /** Uncover the ground, as the building has no place in sight on a deposit of the item. */
  | ({ kind: 'explore'; item: ItemId; building: BuildingType } & Clue)
  /** Place the building, to make the item if there is one. */
  | { kind: 'build'; building: BuildingType; item: ItemId | null }
  | { kind: 'choose_recipe'; building: BuildingType; recipeId: string }
  /** Bring the item to a building by conveyor. */
  | { kind: 'lead'; item: ItemId; to: BuildingType }
  /** The Core lacks some of the item to pay for a building. */
  | { kind: 'supply'; item: ItemId; have: number; needed: number; building: Purpose }
  /** The same, but a conveyor already brings it. */
  | { kind: 'collect'; item: ItemId; have: number; needed: number; building: Purpose }
  /** The Core cannot pay, and nothing makes what it lacks. */
  | { kind: 'recycle'; building: Purpose }
  /** Nothing takes this item from a Barge Pad that is full. */
  | { kind: 'unload'; item: ItemId }
  /** Start the second planet from a Barge Pad. */
  | { kind: 'land' }
  /** The cold stops such a building. */
  | { kind: 'warm'; building: BuildingType }
  /** Link a building to the generators of that kind of power with poles. */
  | { kind: 'connect'; building: BuildingType; power: PowerKind }
  | { kind: 'more_power'; building: GeneratorType }
  /** Corruption slows down such a building. */
  | { kind: 'ward'; building: BuildingType }
  /** The stage will take long, and this is what holds it up. */
  | { kind: 'more'; building: BuildingType; item: ItemId }
  /** The Core gets more of the item than it needs, while this building waits for it. */
  | { kind: 'divert'; item: ItemId; to: BuildingType }
  /** This item holds up others that the Engine wants, on a conveyor into it. */
  | { kind: 'blocked'; item: ItemId }
  /** The item waits in `holder` before a building that never takes it, and holds up what it needs. */
  | {
      kind: 'jammed';
      item: ItemId;
      holder: BuildingType;
      to: BuildingType;
      at: Tile;
      distance: number;
      direction: Direction;
    }
  | { kind: 'wait'; item: ItemId }
  /** The conveyor stands, but the item has not arrived. */
  | { kind: 'on_the_way'; item: ItemId; to: BuildingType }
  | { kind: 'research'; insight: number }
  /** All that the stage needs is on its way. */
  | { kind: 'feeding' }
  | { kind: 'done' };
