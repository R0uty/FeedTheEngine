import type { BuildingType, GeneratorType, PowerKind } from './building';
import type { ItemId } from './items';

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

/** The next useful thing to do. The words for it are up to the UI. */
export type GuideStep =
  /** Place the building on a deposit. The way there is counted from the Engine. */
  | {
      kind: 'extract';
      building: BuildingType;
      item: ItemId;
      distance: number;
      direction: Direction;
    }
  /** Place the building, to make the item if there is one. */
  | { kind: 'build'; building: BuildingType; item: ItemId | null }
  | { kind: 'choose_recipe'; building: BuildingType; recipeId: string }
  /** Bring the item to a building by conveyor. */
  | { kind: 'lead'; item: ItemId; to: BuildingType }
  /** The Core lacks some of the item to pay for a building. */
  | { kind: 'supply'; item: ItemId; have: number; needed: number; building: BuildingType }
  /** The same, but a conveyor already brings it. */
  | { kind: 'collect'; item: ItemId; have: number; needed: number; building: BuildingType }
  /** The Core cannot pay, and nothing makes what it lacks. */
  | { kind: 'recycle'; building: BuildingType }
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
  | { kind: 'wait'; item: ItemId }
  /** The conveyor stands, but the item has not arrived. */
  | { kind: 'on_the_way'; item: ItemId; to: BuildingType }
  | { kind: 'research'; insight: number }
  /** All that the stage needs is on its way. */
  | { kind: 'feeding' }
  | { kind: 'done' };
