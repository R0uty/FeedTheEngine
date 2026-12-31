import type { Placement, Rotation, Tile } from '../shared/building';
import type { Grid } from './grid';

/** The tiles on the straight line between two tiles, both included. */
export function tilesBetween(from: Tile, to: Tile, grid: Grid): Tile[] {
  const dx = grid.across(from.x, to.x);
  const steps = Math.max(Math.abs(dx), Math.abs(to.y - from.y));
  return Array.from({ length: steps + 1 }, (_, i) => ({
    x: grid.column(Math.round(from.x + (dx * i) / (steps || 1))),
    y: Math.round(from.y + ((to.y - from.y) * i) / (steps || 1)),
  }));
}

/**
 * Plans conveyors from one tile to another with at most one corner. The longer side comes first,
 * or the shorter one if `flipBend`. Each conveyor faces the next; the last one continues straight.
 */
export function planBeltLine(
  from: Tile,
  to: Tile,
  rotation: Rotation,
  flipBend: boolean,
  grid: Grid,
): Placement[] {
  const dx = grid.across(from.x, to.x);
  const dy = to.y - from.y;
  const horizontal: Rotation[] = Array<Rotation>(Math.abs(dx)).fill(dx > 0 ? 0 : 2);
  const vertical: Rotation[] = Array<Rotation>(Math.abs(dy)).fill(dy > 0 ? 1 : 3);
  const horizontalFirst = Math.abs(dx) >= Math.abs(dy) !== flipBend;
  const moves = horizontalFirst ? [...horizontal, ...vertical] : [...vertical, ...horizontal];

  let { x, y } = from;
  const line: Placement[] = [];
  for (const move of moves) {
    line.push({ type: 'conveyor', x: grid.column(x), y, rotation: move });
    if (move === 0) x += 1;
    else if (move === 1) y += 1;
    else if (move === 2) x -= 1;
    else y -= 1;
  }
  line.push({ type: 'conveyor', x: grid.column(x), y, rotation: moves.at(-1) ?? rotation });
  return line;
}
