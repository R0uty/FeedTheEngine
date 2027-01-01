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
export type Purpose = BuildingType | 'landing' | 'departure';

/** How to get from one tile to another, the shorter way on the grid of the map (src/world/grid.ts). */
export function directionTo(
  from: Tile,
  to: Tile,
  grid: { across(from: number, to: number): number },
): { distance: number; direction: Direction } {
  const [dx, dy] = [grid.across(from.x, to.x), to.y - from.y];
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
  /** Whether some of it is in sight, but no place that is worth building on. */
  glimpsed: boolean;
  /** Set if some of that is exhausted, so that room alone is not what is missing. */
  exhausted?: true;
  /** Set if all of it that is in sight lies where no conveyor can lead. It does not count as glimpsed. */
  cutOff?: true;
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
  | {
      kind: 'collect';
      item: ItemId;
      have: number;
      needed: number;
      building: Purpose;
      /** What to do if it came any slower. Only where ore runs out. Judged by rates, so the two can waver. */
      instead?: GuideStep;
    }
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
  /** The first ground around the Engine is corrupted, and the player learns what that is good for. */
  | { kind: 'corruption' }
  /** The stage, the Gate or the departure will take long, and this is what holds it up. */
  | {
      kind: 'more';
      building: BuildingType;
      item: ItemId;
      /** What waits for it, if that is not the Engine. */
      to?: 'gate' | 'departure';
      /** Set if a machine works an exhausted field, and there is a place on one with ore left. */
      onFresh?: true;
    }
  /** The Core gets more of the item than it needs, while this building waits for it. */
  | { kind: 'divert'; item: ItemId; to: BuildingType }
  /** This item holds up others that the Engine or the Gate wants, on a conveyor into it. */
  | { kind: 'blocked'; item: ItemId; to?: 'gate' }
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
  /** Build a Research Lab, which is never needed. */
  | { kind: 'research' }
  /** A field that is worked holds less than a fifth, and no machine works a better one. */
  | {
      kind: 'field_low';
      item: ItemId;
      left: number;
      holds: number;
      /** Set if no field of the item on this planet holds more than a fifth. */
      isLast?: true;
    }
  /** The same, but nothing is left of it. */
  | { kind: 'field_empty'; item: ItemId; isLast?: true }
  /** Place the Gate. */
  | { kind: 'gate' }
  /** The Gate lacks some of the item, and gets it. */
  | { kind: 'build_up'; item: ItemId; have: number; needed: number }
  /** The Gate has room for cargo, and the planet can be left. */
  | { kind: 'load'; count: number; capacity: number }
  /** The Gate is full, and the planet can be left. */
  | { kind: 'overload' }
  /** The countdown runs. */
  | { kind: 'leaving' }
  /** All that the stage needs is on its way. */
  | { kind: 'feeding' }
  | { kind: 'done' };
