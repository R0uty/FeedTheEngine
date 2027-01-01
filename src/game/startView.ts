import { BUILDINGS } from '../data/buildings';
import { firstOre } from '../data/engine';
import { TILE_SIZE } from '../shared/grid';
import type { WorldMap } from '../world/generateWorld';
import type { View } from './camera';

const ZOOM = 0.5;
/**
 * What header and build bar cover at most, in pixels at an interface of 100%. That is in the smallest
 * window, with every item in the Core and a notice below them, as there may be after a departure.
 */
const COVERED = { top: 174, bottom: 112 };

interface Window {
  readonly width: number;
  readonly height: number;
  /** In percent. */
  readonly interfaceSize?: number;
}

/**
 * Halfway between the Engine and the ore it needs first, so a new player sees both. Elsewhere, where
 * the barge comes down. On a belt the player chose the place, so the ore may be far away. There no bar
 * and no single notice covers the Engine, which takes the size of the window. Two notices at once may,
 * and panels, until they are closed.
 */
export function startView(world: WorldMap, window?: Window): View {
  const { start, grid } = world;
  const deposit = world.planet === 'home' ? world.startDeposits[firstOre()] : undefined;
  const { x, y } = deposit ?? start;
  let [east, south] = [grid.across(start.x, x) / 2, (y - start.y) / 2];
  if (grid.wraps && window) {
    const { width, height, interfaceSize = 100 } = window;
    const room = (pixels: number, covered = 0) =>
      (pixels / 2 - (covered * interfaceSize) / 100) / (ZOOM * TILE_SIZE) -
      BUILDINGS.engine.size / 2;
    const beside = Math.max(0, room(width));
    east = Math.min(Math.max(east, -beside), beside);
    // Less than nothing if the Engine has to stand below the middle.
    south = Math.min(south, room(height, COVERED.top));
    // Where there is no room for both, the build bar counts: a notice can be closed.
    south = Math.max(south, Math.min(0, -room(height, COVERED.bottom)));
  }
  return { x: (start.x + east) * TILE_SIZE, y: (start.y + south) * TILE_SIZE, zoom: ZOOM };
}
