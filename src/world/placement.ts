import { BUILDINGS } from '../data/buildings';
import { extractionRecipe } from '../data/recipes';
import {
  isMachineType,
  isTransportType,
  type BuildableType,
  type Located,
  type PlacedBuilding,
  type Placement,
  type PlacementProblem,
  type Tile,
} from '../shared/building';
import { addItems, itemEntries, type ItemCounts } from '../shared/items';
import type { WorldMap } from './generateWorld';

/** What the player's progress and the state of the planet allow. */
export interface Access {
  building(type: BuildableType): boolean;
  recipe(recipeId: string): boolean;
  isCorrupted(x: number, y: number): boolean;
  /** Whether one stands on this planet. */
  has(type: BuildableType): boolean;
}

export type PlacementCheck =
  | { ok: true }
  /** `index` is the first placement in the list that is not possible. */
  | { ok: false; reason: PlacementProblem; index: number };

type BuildingAt = (x: number, y: number) => PlacedBuilding | undefined;

/** All tiles a building covers. Their columns may lie beyond the last one. */
export function footprint({ type, x, y }: Located): Tile[] {
  const { size } = BUILDINGS[type];
  return Array.from({ length: size * size }, (_, i) => ({
    x: x + (i % size),
    y: y + Math.floor(i / size),
  }));
}

/** What the Core has to pay. Turning is free, and what gets replaced is refunded. */
export function placementCost(
  buildingAt: BuildingAt,
  placements: readonly Placement[],
): ItemCounts {
  const cost: ItemCounts = {};
  for (const { type, x, y } of placements) {
    const existing = buildingAt(x, y);
    if (existing?.type === type) continue;
    for (const [item, count] of itemEntries(BUILDINGS[type].cost)) addItems(cost, item, count);
    if (!existing) continue;
    for (const [item, count] of itemEntries(BUILDINGS[existing.type].cost))
      addItems(cost, item, -count);
  }
  return cost;
}

/** The one place that decides what may be built. Both previews and commands use it. */
export function checkPlacements(
  world: WorldMap,
  isSeen: (x: number, y: number) => boolean,
  buildingAt: BuildingAt,
  stock: Readonly<ItemCounts>,
  isOpen: Access,
  placements: readonly Placement[],
): PlacementCheck {
  const claimed = new Set<number>();
  const problemWith = (placement: Placement, index: number): PlacementProblem | null => {
    const { type } = placement;
    // What already stands may still be turned, whatever is open.
    if (!isOpen.building(type) && buildingAt(placement.x, placement.y)?.type !== type)
      return 'locked';
    const { onlyOn, single } = BUILDINGS[type];
    if (onlyOn && onlyOn !== world.planet) return 'wrong_planet';
    const isAnother = () => placements.slice(0, index).some((earlier) => earlier.type === type);
    if (single && (isOpen.has(type) || isAnother())) return 'only_one';
    const tiles = footprint(placement);
    if (!Number.isInteger(placement.x) || !Number.isInteger(placement.y)) return 'out_of_bounds';
    if (tiles.some(({ x, y }) => world.terrainAt(x, y) === null)) return 'out_of_bounds';
    // Before anything that would tell what is there.
    if (tiles.some(({ x, y }) => !isSeen(x, y))) return 'unseen';
    const deadly = tiles
      .map(({ x, y }) => world.terrainAt(x, y))
      .find((terrain) => terrain === 'lava' || terrain === 'chasm');
    if (deadly) return deadly;
    for (const { x, y } of tiles) {
      const existing = buildingAt(x, y);
      const replaces = existing && isTransportType(existing.type) && isTransportType(type);
      if (existing && !replaces) return 'occupied';
      const key = world.grid.key(x, y);
      if (claimed.has(key)) return 'occupied';
      claimed.add(key);
    }
    if (BUILDINGS[type].placement === 'deposit') {
      const [first, ...rest] = tiles.map(({ x, y }) => world.depositAt(x, y));
      if (!first || rest.some((deposit) => deposit !== first)) return 'needs_deposit';
      const recipe = isMachineType(type) ? extractionRecipe(type, first) : null;
      if (recipe === null) return 'needs_deposit';
      if (!isOpen.recipe(recipe)) return 'locked_deposit';
    }
    if (
      BUILDINGS[type].placement === 'corrupted' &&
      !tiles.every(({ x, y }) => isOpen.isCorrupted(x, y))
    )
      return 'needs_corruption';
    return null;
  };

  for (const [index, placement] of placements.entries()) {
    const reason = problemWith(placement, index);
    if (reason) return { ok: false, reason, index };
  }
  const missing = itemEntries(placementCost(buildingAt, placements)).some(
    ([item, count]) => count > (stock[item] ?? 0),
  );
  return missing ? { ok: false, reason: 'cannot_afford', index: 0 } : { ok: true };
}
