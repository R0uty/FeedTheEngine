import { GENERATOR_KW, STORAGE_CAPACITY } from '../data/buildings';
import type { ConveyorStatus, Inspection, ItemCount } from '../shared/hud';
import { addItems, itemEntries, type ItemCounts, type ItemId } from '../shared/items';
import { contentsOf } from './contents';
import { TILE_LENGTH, wants, type LogisticsNetwork } from './logistics';
import { machineStatus, recipeOf } from './machines';
import { FULL, powerNeed, type PowerGrid } from './power';
import type { BuildingState } from './state';

export const toList = (counts: Readonly<ItemCounts>): ItemCount[] =>
  itemEntries(counts).map(([item, count]) => ({ item, count }));

function tally(contents: readonly (readonly [ItemId, number])[]): ItemCount[] {
  const counts: ItemCounts = {};
  for (const [item, count] of contents) addItems(counts, item, count);
  return toList(counts);
}

export function inspectBuilding(
  building: BuildingState,
  links: LogisticsNetwork,
  grid: PowerGrid,
): Inspection {
  const { id } = building;
  switch (building.type) {
    case 'engine':
      return { kind: 'engine', id };
    case 'core':
      return { kind: 'core', id, stock: toList(building.stock) };
    case 'conveyor':
    case 'splitter':
    case 'junction':
      return {
        kind: 'transport',
        id,
        status: transportStatus(building, links),
        items: tally(contentsOf(building)),
      };
    case 'storage':
      return {
        kind: 'storage',
        id,
        items: tally(contentsOf(building)),
        count: building.items.length,
        capacity: STORAGE_CAPACITY,
      };
    case 'generator':
      return {
        kind: 'generator',
        id,
        fuelled: building.energy > 0 || itemEntries(building.fuel).length > 0,
        capacityKW: GENERATOR_KW,
        fuel: toList(building.fuel),
        network: grid.summaryOf(id),
      };
    case 'power_pole':
      return { kind: 'pole', id, network: grid.summaryOf(id) };
    default: {
      const recipe = recipeOf(building);
      return {
        kind: 'machine',
        id,
        status: machineStatus(building, grid.satisfaction(id)),
        recipeId: building.recipeId,
        progress: recipe ? Math.min(1, building.progress / (recipe.ticks * FULL)) : 0,
        powerKW: powerNeed(building),
        power: grid.satisfaction(id) / FULL,
        input: toList(building.input),
        output: toList(building.output),
      };
    }
  }
}

function transportStatus(
  building: Extract<BuildingState, { type: 'conveyor' | 'splitter' | 'junction' }>,
  links: LogisticsNetwork,
): ConveyorStatus {
  if (building.type !== 'conveyor') {
    const holding = links.buffers(building.id).filter((buffer) => buffer.ready() !== null);
    if (holding.length === 0) return 'empty';
    const statuses = holding.map(({ outs, ready }): ConveyorStatus => {
      const item = ready();
      const ways = outs.filter((out) => out !== null);
      if (ways.length === 0) return 'leads_nowhere';
      return item && ways.some((out) => wants(out, item)) ? 'moving' : 'refused';
    });
    return statuses.find((status) => status !== 'moving') ?? 'moving';
  }
  const [front] = building.items;
  if (!front) return 'empty';
  if (front.pos < TILE_LENGTH) return 'moving';
  const out = links.belt(building.id)?.out;
  if (!out) return 'leads_nowhere';
  return wants(out, front.item) ? 'waiting' : 'refused';
}
