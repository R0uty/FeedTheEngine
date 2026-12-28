import { firstOre } from '../data/engine';
import { TILE_SIZE } from '../shared/grid';
import type { WorldMap } from '../world/generateWorld';
import type { View } from './camera';

/**
 * Halfway between the Engine and the ore it needs first, so a new player sees both. Elsewhere, where
 * the barge comes down.
 */
export function startView(world: WorldMap): View {
  const middle = world.size / 2;
  const deposit = world.planet === 'home' ? world.startDeposits[firstOre()] : undefined;
  const { x, y } = deposit ?? { x: middle, y: middle };
  return {
    x: ((middle + x) / 2) * TILE_SIZE,
    y: ((middle + y) / 2) * TILE_SIZE,
    zoom: 0.5,
  };
}
