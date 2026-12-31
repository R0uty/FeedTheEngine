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

/** As on a flat map. */
export const WHOLE: Cut = { longest: Infinity, isSeen: () => true };

export const LONGEST = 2 * TILE_SIZE;

export const cutFor = (projection: Projection, longest = LONGEST): Cut =>
  projection.kind === 'flat' ? WHOLE : { longest, isSeen: seenOnBall(projection) };
