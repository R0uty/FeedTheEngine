import type { WorldMap } from '../world/generateWorld';
import { hashUnit } from '../world/noise';
import type { Context, Texture } from './render/context';
import type { Shade } from './render/lightPass';

/** Nearly black, but rock and lava can still be made out. From 0 to 255. */
const DARK = 214;
/** On the last tiles in sight, seen from the dark. It begins on this side, so nothing hides in it. */
const DUSK = [120, 62, 24];
const COLOUR = [9, 8, 13] as const;
/** How dark the caps of a planet are, where nobody can ever be. */
export const BEYOND: Shade = [9, 8, 13, 255].map((part) => (part * DARK) / 255 ** 2) as [
  number,
  number,
  number,
  number,
];

type IsSeen = (x: number, y: number) => boolean;

/** How dark each tile is, row by row. */
export function fogOf({ grid, terrainAt }: WorldMap, isSeen: IsSeen): Uint8ClampedArray {
  const { width, height } = grid;
  const dark = new Uint8ClampedArray(width * height);
  // Nothing hides the stars around a round planet.
  const hides = (x: number, y: number) => terrainAt(x, y) !== null && !isSeen(x, y);
  let border: number[] = [];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (hides(x, y)) {
        // Uneven, like smoke.
        dark[y * width + x] = DARK + 22 * hashUnit(17, x >> 1, y >> 1);
        border.push(y * width + x);
      }
  for (const dusk of DUSK) {
    const next: number[] = [];
    for (const tile of border) {
      const [x, y] = [tile % width, Math.floor(tile / width)];
      for (const [nx, ny] of [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ] as const) {
        const other = grid.key(nx, ny);
        if (other < 0 || dark[other] || terrainAt(nx, ny) === null) continue;
        dark[other] = dusk;
        next.push(other);
      }
    }
    border = next;
  }
  return dark;
}

function paint(picture: ImageData, world: WorldMap, isSeen: IsSeen): void {
  fogOf(world, isSeen).forEach((dark, i) => {
    picture.data.set(COLOUR, i * 4);
    picture.data[i * 4 + 3] = dark;
  });
}

/** A picture of the dark with one pixel for each tile, for the light pass to lay over its light. */
export class Dark {
  readonly picture: ImageData;
  readonly #wraps: boolean;
  #shown = '';

  constructor({ grid }: WorldMap) {
    this.#wraps = grid.wraps;
    this.picture = new ImageData(grid.width, grid.height);
  }

  /** `key` changes whenever more can be seen. Says whether the picture did. */
  show(world: WorldMap, isSeen: IsSeen, key: string): boolean {
    if (key === this.#shown) return false;
    this.#shown = key;
    paint(this.picture, world, isSeen);
    return true;
  }

  /** On a belt it goes on beyond the last column. */
  onGpu(context: Context): Texture {
    const texture = context.texture(this.picture, 0);
    if (this.#wraps) context.repeat(texture);
    return texture;
  }
}
