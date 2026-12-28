import type { ConveyorStatus, Inspection, ItemCount } from '../shared/hud';
import type { ItemCounts } from '../shared/items';
import { engineRoomFor } from './engine';
import { TILE_LENGTH, type BeltNode } from './logistics';
import { machineStatus, recipeOf, usesItem } from './machines';
import { addItems, itemEntries, type BuildingState } from './state';

const toList = (counts: ItemCounts): ItemCount[] =>
  itemEntries(counts).map(([item, count]) => ({ item, count }));

export function inspectBuilding(building: BuildingState, node: BeltNode | undefined): Inspection {
  const { id } = building;
  switch (building.type) {
    case 'engine':
      return { kind: 'engine', id };
    case 'conveyor': {
      const counts: ItemCounts = {};
      for (const { item } of building.items) addItems(counts, item, 1);
      return {
        kind: 'conveyor',
        id,
        status: node ? conveyorStatus(node) : 'empty',
        items: toList(counts),
      };
    }
    default: {
      const recipe = recipeOf(building);
      return {
        kind: 'machine',
        id,
        status: machineStatus(building),
        recipe: recipe?.name ?? null,
        progress: recipe ? building.progress / (recipe.ticks * 1000) : 0,
        input: toList(building.input),
        output: toList(building.output),
      };
    }
  }
}

function conveyorStatus({ belt, next, receiver }: BeltNode): ConveyorStatus {
  const [front] = belt.items;
  if (!front) return 'empty';
  if (front.pos < TILE_LENGTH) return 'moving';
  if (next) return 'waiting';
  if (!receiver) return 'leads_nowhere';
  const wanted =
    receiver.type === 'engine'
      ? engineRoomFor(receiver, front.item) > 0
      : usesItem(receiver, front.item);
  return wanted ? 'waiting' : 'refused';
}
