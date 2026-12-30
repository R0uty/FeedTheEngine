import type Phaser from 'phaser';
import type { WorldMap } from '../world/generateWorld';
import { hashUnit } from '../world/noise';

/** Nearly black, but rock and lava can still be made out. From 0 to 255. */
const DARK = 214;
/** On the last tiles in sight, seen from the dark. It begins on this side, so nothing hides in it. */
const DUSK = [120, 62, 24];
const COLOUR = [9, 8, 13] as const;

type IsSeen = (x: number, y: number) => boolean;

/** How dark each tile is, row by row. */
export function fogOf({ size, terrainAt }: WorldMap, isSeen: IsSeen): Uint8ClampedArray {
  const dark = new Uint8ClampedArray(size * size);
  // Nothing hides the stars around a round planet.
  const hides = (x: number, y: number) => terrainAt(x, y) !== null && !isSeen(x, y);
  let border: number[] = [];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      if (hides(x, y)) {
        // Uneven, like smoke.
        dark[y * size + x] = DARK + 22 * hashUnit(17, x >> 1, y >> 1);
        border.push(y * size + x);
      }
  for (const dusk of DUSK) {
    const next: number[] = [];
    for (const tile of border) {
      const x = tile % size;
      for (const [other, isInside] of [
        [tile - 1, x > 0],
        [tile + 1, x < size - 1],
        [tile - size, tile >= size],
        [tile + size, tile < size * (size - 1)],
      ] as const) {
        if (!isInside || dark[other] || terrainAt(other % size, Math.floor(other / size)) === null)
          continue;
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
  #shown = '';

  constructor({ size }: WorldMap) {
    this.picture = new ImageData(size, size);
  }

  /** `key` changes whenever more can be seen. Says whether the picture did. */
  show(world: WorldMap, isSeen: IsSeen, key: string): boolean {
    if (key === this.#shown) return false;
    this.#shown = key;
    paint(this.picture, world, isSeen);
    return true;
  }
}

export const FOG = 'fog';

/** A picture of the fog with one pixel for each tile. The light layer lays it over its light. */
export class Fog {
  readonly #texture: Phaser.Textures.CanvasTexture;
  #shown = '';

  constructor(scene: Phaser.Scene, { size }: WorldMap) {
    const texture = scene.textures.createCanvas(FOG, size, size);
    if (!texture) throw new Error('No room for the fog');
    this.#texture = texture;
  }

  /** `key` changes whenever more can be seen. Says whether it did. */
  show(world: WorldMap, isSeen: IsSeen, key: string): boolean {
    if (key === this.#shown) return false;
    this.#shown = key;
    const { size } = world;
    const picture = this.#texture.context.createImageData(size, size);
    paint(picture, world, isSeen);
    this.#texture.context.putImageData(picture, 0, 0);
    this.#texture.refresh();
    return true;
  }
}
