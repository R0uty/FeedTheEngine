import { BARGE } from '../data/barges';
import { BUILDINGS, STORAGE_CAPACITY } from '../data/buildings';
import { ENGINE_STAGES } from '../data/engine';
import { isBuiltUp } from '../data/journey';
import { powerNeed } from '../data/power';
import { RECIPES } from '../data/recipes';
import {
  isDemonType,
  isGeneratorType,
  isMachineType,
  isTransportType,
  type BuildingType,
  type Located,
  type Rotation,
  type Tile,
} from '../shared/building';
import { TILE_SIZE } from '../shared/grid';
import type { EngineProgress } from '../shared/hud';
import type { PlanetId } from '../shared/planet';
import type { Building } from '../simulation/simulation';
import { gridOf, type Grid } from '../world/grid';
import { ahead, inputPorts, outputPort } from '../world/ports';

// Which picture a building shows. tools/art/sprites.ts draws them under these names.

type BuildingAt = (x: number, y: number) => Located | undefined;

interface Source {
  itemMovement(conveyorId: number): readonly number[];
  powerOf(id: number): number;
  isDelivering(generatorId: number): boolean;
  /** Whether the cold stops a building. Left out where there is none. */
  isFrozen?(building: Building): boolean;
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
  maw: 12,
  demon_forge: 8,
} as const;
const LAB_FRAMES = 8;
const WARD_FRAMES = 8;
const GATE_FRAMES = 8;
const HEATER_FRAMES = 6;
const GENERATOR_FRAMES = 6;
const BELT_FRAMES = 16;
const STORAGE_LEVELS = 4;

const turn = (rotation: Rotation, quarters: number) => ((rotation + quarters) % 4) as Rotation;
const same = (a: Tile | null, b: Tile, grid: Grid) =>
  a !== null && grid.across(a.x, b.x) === 0 && a.y === b.y;

function feeds(from: Located, tile: Tile, grid: Grid): boolean {
  switch (from.type) {
    case 'conveyor':
      return same(ahead(from, from.rotation), tile, grid);
    case 'splitter':
      return !same(ahead(from, turn(from.rotation, 2)), tile, grid);
    case 'junction':
      return true;
    default:
      return same(outputPort(from), tile, grid);
  }
}

/** Which sides feed a conveyor, as bits: 1 rear, 2 left, 4 right. Without any, the rear is open. */
export function beltShape(belt: Located, buildingAt: BuildingAt, grid: Grid): number {
  const open = (quarters: number, bit: number) => {
    const { x, y } = ahead(belt, turn(belt.rotation, quarters));
    const neighbour = buildingAt(x, y);
    return neighbour && feeds(neighbour, belt, grid) ? bit : 0;
  };
  return open(2, 1) | open(3, 2) | open(1, 4) || 1;
}

/** A Demon Engine that has nothing to eat, neither in its mouth nor in store. */
function isStarving(building: Building): boolean {
  if (!('feed' in building) || !building.feed) return false;
  const { left, items } = building.feed;
  return left === 0 && !Object.values(items).some((count) => count > 0);
}

/** What to show over a building that lacks what keeps it going. */
export function markerOf(
  building: Building,
  source: Source,
): 'no-power' | 'starving' | 'cold' | null {
  const { type } = building;
  if (source.isFrozen?.(building)) return 'cold';
  if (isStarving(building)) return 'starving';
  const needsPower =
    type === 'ward' ||
    type === 'research_lab' ||
    (isMachineType(type) && !!BUILDINGS[type].machine?.powerKW);
  return needsPower && !source.powerOf(building.id) ? 'no-power' : null;
}

export function isWorking(building: Building, source: Source): boolean {
  if (building.type === 'ward') return source.powerOf(building.id) > 0;
  if (building.type === 'heater') return building.left > 0;
  if (building.type === 'gate') return isBuiltUp(building.built);
  if (source.isFrozen?.(building)) return false;
  if (building.type === 'research_lab')
    return building.enabled && building.work !== null && source.powerOf(building.id) > 0;
  if (isGeneratorType(building.type)) return source.isDelivering(building.id);
  if (!isMachineType(building.type) || !('crafting' in building)) return false;
  const { type, recipeId } = building;
  const powered = powerNeed({ type, recipeId }).kW === 0 || source.powerOf(building.id) > 0;
  return building.enabled && building.crafting && powered && !isStarving(building);
}

/** What burns or shines in a building decides the colour of its light. */
export function lightOf(building: Building): 'fire' | 'lamp' | 'pale' | 'infernal' {
  if (building.type === 'core' || building.type === 'research_lab') return 'lamp';
  if (building.type === 'infernal_generator' || isDemonType(building.type)) return 'infernal';
  if (building.type === 'gate') return 'infernal';
  if (building.type === 'ward') return 'pale';
  if (building.type !== 'soul_forge') return 'fire';
  return powerNeed(building).kind === 'infernal' ? 'infernal' : 'pale';
}

/** How a building looks when nothing happens. Also for previews. */
export function stillFrame(building: Located, buildingAt: BuildingAt, grid: Grid): string {
  const { type, rotation } = building;
  switch (type) {
    case 'conveyor':
      return `belt-${beltShape(building, buildingAt, grid)}-${rotation}-0`;
    case 'splitter':
      return `splitter-${rotation}`;
    case 'junction':
    case 'power_pole':
    case 'infernal_pole':
    case 'core':
    case 'barge_pad':
    case 'dead_engine':
      return type;
    case 'storage':
    case 'engine':
      return `${type}-0`;
    default:
      return `${type}-still`;
  }
}

/** Half the picture of a port, and half a tile. */
const PORT_OFFSET = 12 / 64 + 0.5;

/** A picture with its middle at a place in the world. */
export interface PortMark {
  frame: string;
  x: number;
  y: number;
}

/** The marks where items go in and out of a building. */
export function portsOf(building: Located, planet: PlanetId): PortMark[] {
  const { type, rotation } = building;
  if (isTransportType(type)) return [];
  const step = ahead({ x: 0, y: 0 }, rotation);
  const mark = (kind: string, { x, y }: Tile, forward: number): PortMark => ({
    frame: `port-${kind}-${rotation}`,
    x: (x + 0.5 + step.x * PORT_OFFSET * forward) * TILE_SIZE,
    y: (y + 0.5 + step.y * PORT_OFFSET * forward) * TILE_SIZE,
  });
  // Barges are fuelled at home.
  const fuel = type === 'barge_pad' && planet === 'home' ? BARGE.fuelPort : -1;
  const ports = inputPorts(building).map((port, i) => mark(i === fuel ? 'fuel' : 'in', port, 1));
  const out = outputPort(building);
  return out ? [...ports, mark('out', out, -1)] : ports;
}

/** There is a picture and a sound of the Engine for each. On every planet it goes through all. */
const ENGINE_LEVELS = ENGINE_STAGES.length;

type EngineStages = Pick<EngineProgress, 'stage' | 'from' | 'until'>;

/** How much of what an Engine is fed here it has had, from 0 to 1. */
export const engineShare = ({ stage, from, until }: EngineStages): number =>
  (stage - from) / (until - from);

/** Which picture shows it. 0 is the one before its first stage. */
export const engineLevel = (engine: EngineStages): number =>
  Math.round(engineShare(engine) * ENGINE_LEVELS);

/** The picture of a building on its own, for the interface. */
export const pictureOf = (type: BuildingType): string =>
  stillFrame({ type, x: 0, y: 0, rotation: 0 }, () => undefined, gridOf('square'));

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
      return `engine-${engineLevel(building)}`;
    case 'generator':
    case 'infernal_generator':
      return isWorking(building, source)
        ? `${building.type}-${Math.floor(time / 1.5) % GENERATOR_FRAMES}`
        : `${building.type}-still`;
    case 'ward':
      return isWorking(building, source)
        ? `ward-${Math.floor(time / 4) % WARD_FRAMES}`
        : 'ward-still';
    case 'research_lab':
      return isWorking(building, source)
        ? `research_lab-${Math.floor(time / 4) % LAB_FRAMES}`
        : 'research_lab-still';
    case 'gate':
      // Slower than anything else that breathes.
      return isWorking(building, source)
        ? `gate-${Math.floor(time / 8) % GATE_FRAMES}`
        : 'gate-still';
    case 'junction':
    case 'power_pole':
    case 'infernal_pole':
    case 'core':
    case 'barge_pad':
    case 'dead_engine':
      return building.type;
    case 'heater':
      return isWorking(building, source)
        ? `heater-${Math.floor(time / 2 + building.id * 1.7) % HEATER_FRAMES}`
        : 'heater-still';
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
