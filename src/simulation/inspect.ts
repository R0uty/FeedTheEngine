import { generatorOf, LAB, STORAGE_CAPACITY, WARD } from '../data/buildings';
import { GATE } from '../data/journey';
import type { ConveyorStatus, Inspection, ItemCount } from '../shared/hud';
import { addItems, itemEntries, type ItemCounts, type ItemId } from '../shared/items';
import { contentsOf } from './contents';
import type { Ground } from './corruption';
import type { Fields } from './fields';
import { isFuelled } from './barges';
import { isLit, type Warmth } from './cold';
import { cargoCount } from './gate';
import { BARGE } from '../data/barges';
import { TILE_LENGTH, wants, type Capacities, type LogisticsNetwork } from './logistics';
import { isDrill, machineStatus, recipeOf } from './machines';
import { powerNeed } from '../data/power';
import { FULL, type PowerGrid } from './power';
import type { Research } from './research';
import type { BuildingState, PadState } from './state';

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
  warmth: Warmth | null,
  fields: Fields | null,
  { load, cargo }: Capacities,
  research: Research,
): Inspection {
  const { id } = building;
  switch (building.type) {
    case 'engine':
      return { kind: 'engine', id };
    case 'dead_engine':
      return { kind: 'dead_engine', id };
    case 'heater':
      return { kind: 'heater', id, lit: isLit(building), fuel: toList(building.fuel) };
    case 'barge_pad':
      return inspectPad(building, load);
    case 'gate':
      return {
        kind: 'gate',
        id,
        built: toList(GATE.cost).map(({ item, count: needed }) => ({
          item,
          count: building.built[item] ?? 0,
          needed,
        })),
        cargo: toList(building.cargo),
        count: cargoCount(building),
        capacity: cargo,
      };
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
    case 'research_lab': {
      const { work, input } = building;
      const satisfaction = grid.satisfaction(building);
      return {
        kind: 'lab',
        id,
        status: research.status(building, satisfaction, warmth?.stops(building) ?? false),
        technology: work?.technology ?? research.chosen,
        progress: work ? Math.min(1, work.progress / (LAB.ticks * FULL)) : 0,
        powerKW: LAB.powerKW,
        power: satisfaction / FULL,
        corrupted: ground.affects(building),
        records: toList(input),
        missing: research.missing(building),
      };
    }
    default: {
      const recipe = recipeOf(building);
      const need = powerNeed(building);
      const satisfaction = grid.satisfaction(building);
      const field = (isDrill(building) && fields?.level(building.x, building.y)) || null;
      return {
        kind: 'machine',
        id,
        status: machineStatus(building, satisfaction, warmth?.stops(building), field?.left === 0),
        recipeId: building.recipeId,
        progress: recipe ? Math.min(1, building.progress / (recipe.ticks * FULL)) : 0,
        powerKind: need.kind,
        powerKW: need.kW,
        power: satisfaction / FULL,
        corrupted: ground.affects(building),
        feed: building.feed ? toList(building.feed.items) : null,
        field,
        input: toList(building.input),
        output: toList(building.output),
      };
    }
  }
}

const tallyItems = (items: readonly ItemId[]) => tally(items.map((item) => [item, 1]));

/** Whether a landing can start is up to the whole game, so that is filled in there. */
function inspectPad(pad: PadState, load: number): Inspection {
  const { id, barge, partner, outgoing, incoming, fuel } = pad;
  const waitsFor = () => {
    if (barge?.at !== 'home' && barge?.at !== 'there') return null;
    if (barge.cargo.length > 0) return 'unloading';
    if (partner === null) return 'partner';
    return isFuelled(pad) ? 'cargo' : 'fuel';
  };
  return {
    kind: 'pad',
    id,
    barge: barge?.at ?? null,
    seconds: Math.ceil((barge?.left ?? 0) / 20),
    waitsFor: waitsFor(),
    linked: partner !== null,
    fuel: fuel[BARGE.fuel] ?? 0,
    load,
    outgoing: tallyItems(outgoing),
    incoming: tallyItems(incoming),
    cargo: tallyItems(barge?.cargo ?? []),
    landing: null,
  };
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
