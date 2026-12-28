import { POLE_RANGE, POLE_REACH } from '../data/buildings';
import type { Tile } from '../shared/building';

/** Whether two poles are close enough to connect. */
export function polesConnect(a: Tile, b: Tile): boolean {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= POLE_RANGE;
}

/** The tiles a pole serves. A building is served if it touches one of them. */
export function poleArea({ x, y }: Tile): Tile[] {
  const side = 2 * POLE_REACH + 1;
  return Array.from({ length: side * side }, (_, i) => ({
    x: x - POLE_REACH + (i % side),
    y: y - POLE_REACH + Math.floor(i / side),
  }));
}
