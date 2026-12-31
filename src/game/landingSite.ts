import { BUILDINGS } from '../data/buildings';
import type { Tile } from '../shared/building';
import { TILE_SIZE } from '../shared/grid';
import { COLORS, hex } from './colors';
import type { ShapeList } from './render/shapes';

const BONE = hex(COLORS.bone);
const IRON = hex(COLORS.iron);
/** In tiles, from the middle of the Engine to its side. */
export const HALF_ENGINE = BUILDINGS.engine.size / 2;

/**
 * The outline of the Engine with its middle at the corner of a tile. The form tells what it means: a pale
 * square where it can land, a dark one with a cross where it cannot, and a ring around the marked place.
 * All lines have dark borders, as the ground may be pale. `zoom` is that of this place.
 */
export function addSite(
  shapes: ShapeList,
  at: Tile,
  kind: 'allowed' | 'refused' | 'marked',
  zoom: number,
): void {
  const [x, y] = [at.x * TILE_SIZE, at.y * TILE_SIZE];
  const half = HALF_ENGINE * TILE_SIZE;
  const isRefused = kind === 'refused';
  const isMarked = kind === 'marked';
  shapes.rect(
    x - half,
    y - half,
    2 * half,
    2 * half,
    isRefused ? IRON : BONE,
    isRefused ? 0.6 : 0.25,
  );
  // First the dark borders of all lines, or they would cross the pale ones.
  for (const [wider, colour] of [
    [3, IRON],
    [0, BONE],
  ] as const) {
    const line = ((isMarked ? 4 : 2) + wider) / zoom;
    shapes.outline(x - half, y - half, 2 * half, 2 * half, line, colour);
    if (isMarked) shapes.ring(x, y, 2 * half, (2 + wider) / zoom, colour);
    if (!isRefused) continue;
    const arm = half * 0.6;
    for (const slope of [1, -1])
      shapes.line(
        [
          { x: x - arm, y: y - slope * arm },
          { x: x + arm, y: y + slope * arm },
        ],
        line,
        colour,
      );
  }
}
