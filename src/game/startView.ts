import { firstOre } from '../data/engine';
import { TILE_SIZE } from '../shared/grid';
import type { WorldMap } from '../world/generateWorld';
import type { View } from './camera';

/**
 * Halfway between the Engine and the ore it needs first, so a new player sees both. Elsewhere, where
 * the barge comes down.
 */
export function startView(world: WorldMap): View {
  const { start, grid } = world;
  const deposit = world.planet === 'home' ? world.startDeposits[firstOre()] : undefined;
  const { x, y } = deposit ?? start;
  return {
    x: (start.x + grid.across(start.x, x) / 2) * TILE_SIZE,
    y: ((start.y + y) / 2) * TILE_SIZE,
    zoom: 0.5,
  };
}
