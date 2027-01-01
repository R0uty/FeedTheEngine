import { TILE_SIZE } from '../../shared/grid';
import { seenOnBall, type Projection } from './projection';

/**
 * How things are cut into pieces. The ground of a ball is round, but what the graphics card draws
 * between corners is flat: uncut, the Engine would float up to 8 pixels off its ground.
 */
export interface Cut {
  /** Of a side of a piece, in world pixels. */
  readonly longest: number;
  /** Whether a piece can be seen that reaches so far around its middle. */
  readonly isSeen: (x: number, y: number, reach: number) => boolean;
}

/**
 * Goes through the pieces of a rectangle that can be seen: their borders, and the same as shares of the
 * whole, from 0 to 1. Neighbours reckon the same numbers for the corners that they share, so no gap opens.
 */
export function forPieces(
  { longest, isSeen }: Cut,
  left: number,
  top: number,
  width: number,
  height: number,
  take: (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    u0: number,
    v0: number,
    u1: number,
    v1: number,
  ) => void,
): void {
  const [columns, lines] = [width, height].map((side) =>
    Math.max(Math.ceil(side / longest), 1),
  ) as [number, number];
  const reach = Math.hypot(width / columns, height / lines) / 2;
  for (let line = 0; line < lines; line++)
    for (let column = 0; column < columns; column++) {
      const [u0, u1] = [column / columns, (column + 1) / columns];
      const [v0, v1] = [line / lines, (line + 1) / lines];
      const [x0, x1] = [left + u0 * width, left + u1 * width];
      const [y0, y1] = [top + v0 * height, top + v1 * height];
      if (isSeen((x0 + x1) / 2, (y0 + y1) / 2, reach)) take(x0, y0, x1, y1, u0, v0, u1, v1);
    }
}

/** As on a flat map. */
export const WHOLE: Cut = { longest: Infinity, isSeen: () => true };

export const LONGEST = 2 * TILE_SIZE;

export const cutFor = (projection: Projection, longest = LONGEST): Cut =>
  projection.kind === 'flat' ? WHOLE : { longest, isSeen: seenOnBall(projection) };
