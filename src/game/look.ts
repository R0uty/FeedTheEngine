import { STORAGE_CAPACITY } from '../data/buildings';
import { powerNeed } from '../data/power';
import { RECIPES } from '../data/recipes';
import {
  isGeneratorType,
  isMachineType,
  type Located,
  type Rotation,
  type Tile,
} from '../shared/building';
import type { Building } from '../simulation/simulation';
import { ahead, outputPort } from '../world/ports';

// Which picture a building shows. tools/art/sprites.ts draws them under these names.

type BuildingAt = (x: number, y: number) => Located | undefined;

interface Source {
  itemMovement(conveyorId: number): readonly number[];
  powerOf(id: number): number;
  isDelivering(generatorId: number): boolean;
}

const TICKS_PER_SECOND = 20;
/** Work on a craft that one tick at full power does. */
const FULL = 1000;
/** Pictures for one round of each machine. */
const FRAMES = {
  extractor: 12,
  furnace: 6,
  assembler: 16,
  arc_furnace: 6,
  deep_extractor: 12,
  soul_forge: 8,
} as const;
const GENERATOR_FRAMES = 6;
const BELT_FRAMES = 16;
const STORAGE_LEVELS = 4;

const turn = (rotation: Rotation, quarters: number) => ((rotation + quarters) % 4) as Rotation;
const same = (a: Tile | null, b: Tile) => a !== null && a.x === b.x && a.y === b.y;

function feeds(from: Located, tile: Tile): boolean {
  switch (from.type) {
    case 'conveyor':
      return same(ahead(from, from.rotation), tile);
    case 'splitter':
      return !same(ahead(from, turn(from.rotation, 2)), tile);
    case 'junction':
      return true;
    default:
      return same(outputPort(from), tile);
  }
}

/** Which sides feed a conveyor, as bits: 1 rear, 2 left, 4 right. Without any, the rear is open. */
export function beltShape(belt: Located, buildingAt: BuildingAt): number {
  const open = (quarters: number, bit: number) => {
    const { x, y } = ahead(belt, turn(belt.rotation, quarters));
    const neighbour = buildingAt(x, y);
    return neighbour && feeds(neighbour, belt) ? bit : 0;
  };
  return open(2, 1) | open(3, 2) | open(1, 4) || 1;
}

export function isWorking(building: Building, source: Source): boolean {
  if (isGeneratorType(building.type)) return source.isDelivering(building.id);
  if (!isMachineType(building.type) || !('crafting' in building)) return false;
  const { type, recipeId } = building;
  const powered = powerNeed({ type, recipeId }).kW === 0 || source.powerOf(building.id) > 0;
  return building.enabled && building.crafting && powered;
}

/** What burns or shines in a building decides the colour of its light. */
export function lightOf(building: Building): 'fire' | 'pale' | 'infernal' {
  if (building.type === 'infernal_generator') return 'infernal';
  if (building.type !== 'soul_forge') return 'fire';
  return powerNeed(building).kind === 'infernal' ? 'infernal' : 'pale';
}

/** How a building looks when nothing happens. Also for previews. */
export function stillFrame(building: Located, buildingAt: BuildingAt): string {
  const { type, rotation } = building;
  switch (type) {
    case 'conveyor':
      return `belt-${beltShape(building, buildingAt)}-${rotation}-0`;
    case 'splitter':
      return `splitter-${rotation}`;
    case 'junction':
    case 'power_pole':
    case 'infernal_pole':
    case 'core':
      return type;
    case 'storage':
    case 'engine':
      return `${type}-0`;
    default:
      return `${type}-still`;
  }
}

/**
 * How a building looks now. `time` is in ticks, with fractions. Machines turn with their progress, so
 * they slow down when power is short. The shape of a conveyor only changes with its neighbours, so it
 * is passed in.
 */
export function frameOf(building: Building, source: Source, time: number, shape = 1): string {
  switch (building.type) {
    case 'conveyor': {
      const { id, items, rotation } = building;
      const runs = items.length === 0 || source.itemMovement(id).some((moved) => moved > 0);
      // Two pixels per picture, as fast as the items.
      return `belt-${shape}-${rotation}-${runs ? Math.floor(time * 2) % BELT_FRAMES : 0}`;
    }
    case 'splitter':
      return `splitter-${building.rotation}`;
    case 'storage':
      return `storage-${Math.ceil((building.items.length / STORAGE_CAPACITY) * STORAGE_LEVELS)}`;
    case 'engine':
      return `engine-${building.stage}`;
    case 'generator':
    case 'infernal_generator':
      return isWorking(building, source)
        ? `${building.type}-${Math.floor(time / 1.5) % GENERATOR_FRAMES}`
        : `${building.type}-still`;
    case 'junction':
    case 'power_pole':
    case 'infernal_pole':
    case 'core':
      return building.type;
  }
  if (!isWorking(building, source)) return `${building.type}-still`;
  const frames = FRAMES[building.type];
  if (building.type === 'furnace' || building.type === 'arc_furnace')
    // Neighbours do not flicker together.
    return `${building.type}-${Math.floor(time / 2 + building.id * 1.7) % frames}`;
  if (building.type === 'soul_forge') {
    const { kind } = powerNeed(building);
    return `soul_forge-${kind}-${Math.floor(time / 2 + building.id * 1.7) % frames}`;
  }
  const recipe = building.recipeId === null ? undefined : RECIPES[building.recipeId];
  const done = recipe ? building.progress / (recipe.ticks * FULL) : 0;
  const rounds = recipe ? Math.max(1, Math.round(recipe.ticks / TICKS_PER_SECOND)) : 1;
  return `${building.type}-${Math.floor(done * rounds * frames) % frames}`;
}
