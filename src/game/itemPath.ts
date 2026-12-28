import type { Rotation, Tile } from '../shared/building';
import { ahead } from '../world/ports';

const TILE_LENGTH = 256;

/**
 * Where an item is, in tiles. It enters from the rear (0), left (1) or right (2), passes the middle
 * and leaves at the front. Positions below 0 are on the tile it came from.
 */
export function itemPoint(
  belt: Tile & { readonly rotation: Rotation },
  pos: number,
  from: 0 | 1 | 2,
): { x: number; y: number } {
  const alongEntry = from !== 0 && pos < TILE_LENGTH / 2;
  const direction = alongEntry
    ? (((belt.rotation + (from === 1 ? 1 : 3)) % 4) as Rotation)
    : belt.rotation;
  const step = ahead({ x: 0, y: 0 }, direction);
  const distance = pos / TILE_LENGTH - 0.5;
  return { x: belt.x + 0.5 + step.x * distance, y: belt.y + 0.5 + step.y * distance };
}
