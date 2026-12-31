import type { Tile } from '../shared/building';

/** The first ores lie on the four sides of where a game begins. The seed decides which goes where. */
export const SIDES = 4;

/** How far out a first ore lies, and how far to the side. Seen from the start, looking out. */
export interface StartRange {
  readonly out: readonly [least: number, most: number];
  readonly aside: readonly [least: number, most: number];
}
/** Of the very first one, which stays near, where it is in view. */
export const FIRST_ORE: StartRange = { out: [17, 20], aside: [1, 6] };
export const OTHER_ORE: StartRange = { out: [18, 27], aside: [-9, 9] };

/** Scattered deposits stay out of this area around the start. */
export const START_RADIUS = 48;

/** The Core's north-west corner from the start, if the first ore is on the last side. */
const CORE_OFFSET = { x: -9, y: -12 };
export const CORE_SIZE = 4;

/** Quarter turns around the start, clockwise as seen on the screen. */
function turned({ x, y }: Tile, quarters: number): { x: number; y: number } {
  let tile = { x, y };
  for (let i = 0; i < quarters % SIDES; i++) tile = { x: -tile.y, y: tile.x };
  return tile;
}

/** The middle of a first ore, from the start. */
export const oreOffset = (side: number, out: number, aside: number) =>
  turned({ x: aside, y: -out }, side + 1);

/** The Core's north-west corner from the start, if the first ore is on that side. */
export function coreOffset(side: number): { x: number; y: number } {
  // A corner turns into another one.
  let core = CORE_OFFSET;
  for (let i = 0; i < (side + 1) % SIDES; i++) core = { x: -core.y - CORE_SIZE, y: core.x };
  return core;
}
