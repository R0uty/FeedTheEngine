import { itemEntries, type ItemCounts, type ItemId } from '../shared/items';
import { recipeOf } from './machines';
import { recordsInWork } from './research';
import type { BuildingState } from './state';

const single = (item: ItemId): [ItemId, number] => [item, 1];

/** Everything inside a building, including the inputs of an unfinished craft. */
export function contentsOf(building: BuildingState): [ItemId, number][] {
  switch (building.type) {
    case 'conveyor':
      return building.items.map(({ item }) => single(item));
    case 'splitter':
      return building.item ? [single(building.item)] : [];
    case 'junction':
      return building.lanes.flatMap((lane) => (lane ? [single(lane.item)] : []));
    case 'storage':
      return building.items.map(single);
    case 'generator':
    case 'infernal_generator':
    case 'heater':
      return itemEntries(building.fuel);
    case 'barge_pad': {
      const { fuel, outgoing, incoming, barge } = building;
      const cargo = barge?.cargo ?? [];
      return [...itemEntries(fuel), ...[...outgoing, ...incoming, ...cargo].map(single)];
    }
    case 'research_lab':
      return [...itemEntries(building.input), ...recordsInWork(building).map(single)];
    case 'core':
      return itemEntries(building.stock);
    case 'gate':
      return [building.built, building.cargo, building.kit].flatMap(itemEntries);
    case 'power_pole':
    case 'infernal_pole':
    case 'ward':
    case 'engine':
    case 'dead_engine':
      return [];
    default: {
      const inProgress: ItemCounts = building.crafting ? (recipeOf(building)?.inputs ?? {}) : {};
      const feed = building.feed?.items ?? {};
      return [building.input, building.output, inProgress, feed].flatMap(itemEntries);
    }
  }
}
