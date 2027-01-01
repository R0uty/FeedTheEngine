import { BUILDINGS } from '../data/buildings';
import { BUILDING_TYPES, type BuildingType, type Located, type Tile } from '../shared/building';
import { TILE_SIZE } from '../shared/grid';
import type { Grid } from '../world/grid';
import type { Frame } from './render/atlas';
import { farnessOf } from './render/ballLight';
import {
  shrinkOf,
  toScreen,
  underPoint,
  zoomFrom,
  type BallView,
  type Point,
} from './render/projection';
import {
  GROUND_LEVEL,
  heightName,
  RELIEF_SCALE,
  shadowName,
  shadowPart,
  UPRIGHT,
} from './render/reliefSheet';

// How high buildings are, and how far they stand up now. On a ball only: a flat map has no up.

/** Red, green, blue and alpha of each pixel. */
interface Pixels {
  readonly width: number;
  readonly data: Uint8ClampedArray;
}

interface Heights {
  readonly frame: Frame;
  /** A picture that leans back, with nothing below it. */
  readonly isUpright: boolean;
  /** Of its highest point, in world pixels. */
  readonly most: number;
  /** Of its lowest point. Below 0 in a pit. */
  readonly least: number;
  /** What can be seen of its shadow: pictures, and where they lie in the whole one, in world pixels. */
  readonly shadow: readonly { readonly frame: string; readonly x: number; readonly y: number }[];
}

/** The heights of all buildings that stand up. */
export class Relief {
  readonly #sheet: Pixels;
  readonly #heights = new Map<BuildingType, Heights>();

  constructor(frames: ReadonlyMap<string, Frame>, sheet: Pixels) {
    this.#sheet = sheet;
    for (const type of BUILDING_TYPES) {
      const frame = frames.get(heightName(type));
      if (!frame) continue;
      let [most, least] = [0, 0];
      for (let y = 0; y < frame.h; y++)
        for (let x = 0; x < frame.w; x++) {
          const level = this.#level(frame, x, y) ?? 0;
          most = Math.max(most, level);
          least = Math.min(least, level);
        }
      this.#heights.set(type, {
        frame,
        isUpright: UPRIGHT.has(type),
        most,
        least,
        shadow: shadowIn(frames, type),
      });
    }
  }

  /** `null` for a building that is flat. */
  of(type: BuildingType): Heights | null {
    return this.#heights.get(type) ?? null;
  }

  /** Of the highest building. */
  get most(): number {
    return Math.max(0, ...[...this.#heights.values()].map(({ most }) => most));
  }

  /**
   * How high a building is at a place, in world pixels from the north-west corner of its tiles. Its
   * picture reaches further north than they do. `null` beside the building.
   */
  at(type: BuildingType, x: number, y: number): number | null {
    const heights = this.#heights.get(type);
    if (!heights) return null;
    const { frame } = heights;
    const above = frame.h - (BUILDINGS[type].size * TILE_SIZE) / RELIEF_SCALE;
    const [column, row] = [Math.floor(x / RELIEF_SCALE), Math.floor(y / RELIEF_SCALE + above)];
    if (column < 0 || row < 0 || column >= frame.w || row >= frame.h) return null;
    return this.#level(frame, column, row);
  }

  #level(frame: Frame, x: number, y: number): number | null {
    const { width, data } = this.#sheet;
    const at = ((frame.y + y) * width + frame.x + x) * 4;
    return (data[at + 1] ?? 0) < 128 ? null : (data[at] ?? 0) - GROUND_LEVEL;
  }
}

function shadowIn(frames: ReadonlyMap<string, Frame>, type: BuildingType): Heights['shadow'] {
  const whole = frames.get(shadowName(type));
  const parts: { frame: string; x: number; y: number }[] = [];
  for (let i = 0; whole; i++) {
    const frame = shadowPart(type, i);
    const part = frames.get(frame);
    if (!part) break;
    const [x, y] = [part.x - whole.x, part.y - whole.y];
    parts.push({ frame, x: x * RELIEF_SCALE, y: y * RELIEF_SCALE });
  }
  return parts;
}

/** How buildings stand now. */
export interface Rise {
  readonly relief: Relief;
  /** How far they are up, from 0 to 1. */
  readonly share: number;
  /** How much of their shadows can be seen, from 0 to 1. */
  readonly shade: number;
}

/** From so many pixels for a tile on, buildings stand as high as they can, and from so many they are flat. */
const TALL = { all: 32, none: 16 } as const;
/**
 * From afar there is nothing to be made out, and at the edge of the planet they would look like thorns. On
 * a large screen tiles are still large when the whole planet is in view, so that counts too.
 */
export function nearnessOf(view: BallView): number {
  const pixels = zoomFrom(view) * shrinkOf(view.y) * TILE_SIZE;
  const size = Math.min(Math.max((pixels - TALL.none) / (TALL.all - TALL.none), 0), 1);
  return size * (1 - farnessOf(view));
}

const MOVE_MS = 200;

/** Lets buildings sink, and rise again. With the time of the frames, as one may build in a pause. */
export class Lift {
  #share: number | null = null;

  /** To be called in every frame. How far up they are, from 0 to 1. */
  update(isUp: boolean, elapsedMs: number): number {
    const to = isUp ? 1 : 0;
    const from = this.#share ?? to;
    const way = elapsedMs / MOVE_MS;
    this.#share = from + Math.min(Math.max(to - from, -way), way);
    return this.#share ** 2 * (3 - 2 * this.#share);
  }
}

/** World pixels from one height to the next, when looking for what is under the pointer. */
const LOOK_STEP = 2;

/** The place of the map whose point at this height is seen at a point of the screen. */
function placeUnder(view: BallView, at: Point, lift: number): Point | null {
  let aim = at;
  // What is raised is seen a little beside its place. Going back by as much leads closer each time.
  for (let i = 0; i < 3; i++) {
    const place = underPoint(view, aim.x, aim.y);
    const seen = place && toScreen(view, place.x, place.y, lift);
    if (!seen) return null;
    aim = { x: aim.x + at.x - seen.x, y: aim.y + at.y - seen.y };
  }
  return underPoint(view, aim.x, aim.y);
}

/**
 * A tile of the building whose wall or roof is seen at a point of the screen. `null` if that is the
 * ground or something flat. What is higher hides what is lower.
 */
export function raisedUnder(
  view: BallView,
  at: Point,
  { relief, share }: Rise,
  grid: Grid,
  buildingAt: (x: number, y: number) => Located | undefined,
): Tile | null {
  if (share <= 0) return null;
  for (let level = relief.most; level > 0; level -= LOOK_STEP) {
    const place = placeUnder(view, at, level * share);
    if (!place) continue;
    const column = grid.column(Math.floor(place.x / TILE_SIZE));
    const row = Math.floor(place.y / TILE_SIZE);
    // A picture reaches less than a tile further north than the building, and covers what is there.
    for (const line of [row + 1, row]) {
      const building = buildingAt(column, line);
      if (!building) continue;
      const { type, x, y } = building;
      const east = grid.across(x * TILE_SIZE, place.x, TILE_SIZE);
      const height = relief.at(type, east, place.y - y * TILE_SIZE) ?? 0;
      // One sees the ground below what only leans over it.
      if (height >= level && !(relief.of(type)?.isUpright && height > level + 2 * LOOK_STEP))
        return { x: column, y: Math.max(row, y) };
    }
  }
  return null;
}
