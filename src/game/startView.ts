import { BUILDINGS } from '../data/buildings';
import { firstOre } from '../data/engine';
import { TILE_SIZE } from '../shared/grid';
import type { WorldMap } from '../world/generateWorld';
import type { View } from './camera';

const ZOOM = 0.5;
/**
 * What header and build bar cover at most, in pixels: in a small window with the largest interface, and
 * with every item in the Core, as after a departure.
 */
const COVERED = { top: 160, bottom: 150 };

/**
 * Halfway between the Engine and the ore it needs first, so a new player sees both. Elsewhere, where
 * the barge comes down. On a belt the player chose the place, so the ore may be far away. There the
 * whole Engine stays in view, which takes the size of the window.
 */
export function startView(world: WorldMap, window?: { width: number; height: number }): View {
  const { start, grid } = world;
  const deposit = world.planet === 'home' ? world.startDeposits[firstOre()] : undefined;
  const { x, y } = deposit ?? start;
  let [east, south] = [grid.across(start.x, x) / 2, (y - start.y) / 2];
  if (grid.wraps && window) {
    const room = (pixels: number) =>
      Math.max(0, pixels / (ZOOM * TILE_SIZE) - BUILDINGS.engine.size / 2);
    const beside = room(window.width / 2);
    east = Math.min(Math.max(east, -beside), beside);
    south = Math.min(south, room(window.height / 2 - COVERED.top));
    south = Math.max(south, -room(window.height / 2 - COVERED.bottom));
  }
  return { x: (start.x + east) * TILE_SIZE, y: (start.y + south) * TILE_SIZE, zoom: ZOOM };
}
