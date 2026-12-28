import { generatorOf, STORAGE_CAPACITY, WARD } from '../data/buildings';
import type { ConveyorStatus, Inspection, ItemCount } from '../shared/hud';
import { addItems, itemEntries, type ItemCounts, type ItemId } from '../shared/items';
import { contentsOf } from './contents';
import type { Ground } from './corruption';
import { TILE_LENGTH, wants, type LogisticsNetwork } from './logistics';
import { machineStatus, recipeOf } from './machines';
import { powerNeed } from '../data/power';
import { FULL, type PowerGrid } from './power';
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
  ground: Ground,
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
    case 'infernal_generator':
      return {
        kind: 'generator',
        id,
        fuelled: building.energy > 0 || itemEntries(building.fuel).length > 0,
        capacityKW: generatorOf(building.type).powerKW,
        fuel: toList(building.fuel),
        network: grid.summaryOf(building),
      };
    case 'power_pole':
    case 'infernal_pole':
      return { kind: 'pole', id, network: grid.summaryOf(building) };
    case 'ward':
      return {
        kind: 'ward',
        id,
        holds: grid.satisfaction(building) > 0,
        powerKW: WARD.powerKW,
        network: grid.summaryOf(building),
      };
    default: {
      const recipe = recipeOf(building);
      const need = powerNeed(building);
      const satisfaction = grid.satisfaction(building);
      return {
        kind: 'machine',
        id,
        status: machineStatus(building, satisfaction),
        recipeId: building.recipeId,
        progress: recipe ? Math.min(1, building.progress / (recipe.ticks * FULL)) : 0,
        powerKind: need.kind,
        powerKW: need.kW,
        power: satisfaction / FULL,
        corrupted: ground.affects(building),
        feed: building.feed ? toList(building.feed.items) : null,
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
