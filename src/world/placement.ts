import { BUILDINGS } from '../data/buildings';
import { extractionRecipe } from '../data/recipes';
import type {
  Located,
  PlacedBuilding,
  Placement,
  PlacementProblem,
  Tile,
} from '../shared/building';
import type { WorldMap } from './generateWorld';

export type PlacementCheck =
  | { ok: true }
  /** `index` is the first placement in the list that is not possible. */
  | { ok: false; reason: PlacementProblem; index: number };

/** All tiles a building covers. */
export function footprint({ type, x, y }: Located): Tile[] {
  const { size } = BUILDINGS[type];
  return Array.from({ length: size * size }, (_, i) => ({
    x: x + (i % size),
    y: y + Math.floor(i / size),
  }));
}

/** The one place that decides what may be built. Both previews and commands use it. */
export function checkPlacements(
  world: WorldMap,
  buildingAt: (x: number, y: number) => PlacedBuilding | undefined,
  placements: readonly Placement[],
): PlacementCheck {
  const claimed = new Set<number>();
  const problemWith = (placement: Placement): PlacementProblem | null => {
    const tiles = footprint(placement);
    if (!Number.isInteger(placement.x) || !Number.isInteger(placement.y)) return 'out_of_bounds';
    if (tiles.some(({ x, y }) => world.terrainAt(x, y) === null)) return 'out_of_bounds';
    if (tiles.some(({ x, y }) => world.terrainAt(x, y) === 'lava')) return 'lava';
    for (const { x, y } of tiles) {
      const existing = buildingAt(x, y);
      const turnsConveyor = existing?.type === 'conveyor' && placement.type === 'conveyor';
      if (existing && !turnsConveyor) return 'occupied';
      const key = y * world.size + x;
      if (claimed.has(key)) return 'occupied';
      claimed.add(key);
    }
    if (BUILDINGS[placement.type].placement === 'deposit') {
      const [first, ...rest] = tiles.map(({ x, y }) => world.depositAt(x, y));
      if (!first || rest.some((deposit) => deposit !== first)) return 'needs_deposit';
      if (!extractionRecipe(first)) return 'deposit_unusable';
    }
    return null;
  };

  for (const [index, placement] of placements.entries()) {
    const reason = problemWith(placement);
    if (reason) return { ok: false, reason, index };
  }
  return { ok: true };
}
