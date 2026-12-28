import { firstOre } from '../data/engine';
import { TILE_SIZE } from '../shared/grid';
import type { WorldMap } from '../world/generateWorld';
import type { View } from './camera';

/** Halfway between the Engine and the ore it needs first, so a new player sees both. */
export function startView(world: WorldMap): View {
  const deposit = world.startDeposits[firstOre()];
  const middle = world.size / 2;
  return {
    x: ((middle + deposit.x) / 2) * TILE_SIZE,
    y: ((middle + deposit.y) / 2) * TILE_SIZE,
    zoom: 0.5,
  };
}
