import { existsSync, readFileSync } from 'node:fs';
import type { DepositResource } from '../../src/data/resources.ts';
import type { ItemId } from '../../src/shared/items.ts';
import type { TechnologyId } from '../../src/shared/technology.ts';
import { sourceFile } from './paintedSprites.ts';
import { fromCache } from './png.ts';
import type { Picture, Vec } from './solid.ts';

// Items and ore painted by ChatGPT Astra. `npm run art:painted` keeps small copies in `SOURCES`, and
// `npm run art` makes the pictures of the game from them.

export const ITEM_WIDTH = 24;
export const ITEM_HEIGHT = 28;
/** Kept so many times larger than in the game. */
export const ITEM_DETAIL = 4;
/** The longer side of a cluster of ore, as it is kept. */
export const CLUSTER = 320;

/** Twice the size at which the tech tree shows one. */
export const TECHNOLOGY_SIZE = 112;

export const itemFile = (item: ItemId) => sourceFile('item', item);
export const depositFile = (resource: DepositResource) => sourceFile('deposit', resource);
export const technologyFile = (id: TechnologyId) => sourceFile('technology', id);
export const CORRUPTION_FILE = sourceFile('ground', 'corruption');

const loaded = new Map<string, Picture>();
export function load(file: string): Picture {
  const picture = loaded.get(file) ?? fromCache(readFileSync(file));
  loaded.set(file, picture);
  return picture;
}

type Pixel = [red: number, green: number, blue: number, alpha: number];

/** The colour between four pixels, counted from the middle of the picture. Clear outside. */
function between({ width, height, pixels }: Picture, x: number, y: number): Pixel {
  const [u, v] = [x + width / 2 - 0.5, y + height / 2 - 0.5];
  const [left, top] = [Math.floor(u), Math.floor(v)];
  const sum: Pixel = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) {
    const [dx, dy] = [i % 2, i >> 1];
    const [px, py] = [left + dx, top + dy];
    if (px < 0 || py < 0 || px >= width || py >= height) continue;
    const at = (py * width + px) * 4;
    const share = (dx ? u - left : 1 - u + left) * (dy ? v - top : 1 - v + top);
    const alpha = (pixels[at + 3] ?? 0) * share;
    sum[3] += alpha;
    for (const c of [0, 1, 2] as const) sum[c] += (pixels[at + c] ?? 0) * alpha;
  }
  return sum;
}

/** The mean of 16 places in each pixel of a picture, as `at` gives them for places in the middle of it. */
function shrunk(width: number, height: number, at: (x: number, y: number) => Pixel): Picture {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const sum: Pixel = [0, 0, 0, 0];
      for (let i = 0; i < 16; i++) {
        const part = at(x + ((i % 4) + 0.5) / 4, y + ((i >> 2) + 0.5) / 4);
        for (const c of [0, 1, 2, 3] as const) sum[c] += part[c];
      }
      const [r, g, b, alpha] = sum;
      if (alpha) pixels.set([r / alpha, g / alpha, b / alpha, alpha / 16], (y * width + x) * 4);
    }
  return { width, height, pixels };
}

/**
 * How much of its red, green and blue an item gets, to be seen on the dark tread of a conveyor. Iron is
 * pale and coal is black, or one could be taken for the other. Steel is bluer than iron plates.
 */
const LIGHT: Partial<Record<ItemId, Vec>> = {
  iron_ore: [1.4, 1.42, 1.5],
  iron_plate: [1.45, 1.47, 1.5],
  steel: [1.05, 1.3, 1.6],
  coal: [0.95, 0.95, 1],
  soulsteel: [1.2, 1.3, 1.25],
  relay: [1.25, 1.25, 1.25],
  still_iron: [1.15, 1.2, 1.25],
  field_record: [1.2, 1.2, 1.2],
  deep_record: [1.5, 1.8, 2],
  bound_record: [1.4, 1.6, 1.4],
};

/** `null` if it is not painted. */
export function paintedItem(item: ItemId): (() => Picture) | null {
  if (!existsSync(itemFile(item))) return null;
  return () => {
    const source = load(itemFile(item));
    const light = LIGHT[item] ?? [1, 1, 1];
    const picture = shrunk(ITEM_WIDTH, ITEM_HEIGHT, (x, y) =>
      between(source, (x - ITEM_WIDTH / 2) * ITEM_DETAIL, (y - ITEM_HEIGHT / 2) * ITEM_DETAIL),
    );
    const { pixels } = picture;
    for (let i = 0; i < pixels.length; i++)
      if (i % 4 < 3) pixels[i] = (pixels[i] ?? 0) * (light[i % 4] ?? 1);
    return picture;
  };
}

/** Clusters on a field that repeats: where, turned how far and how large, in shares of the field. */
const FIELD = [
  // Small ones below, where the large ones leave gaps.
  [0, 0.26, 0.5, 0.4],
  [0.5, 0.27, -0.45, 0.4],
  [0, 0.76, -0.4, 0.4],
  [0.5, 0.78, 0.1, 0.4],
  [0.25, 0.27, 0.35, 0.46],
  [0.77, 0.25, -0.3, 0.46],
  [0.27, 0.77, -0.2, 0.46],
  [0.75, 0.77, 0.25, 0.46],
  [0, 0, 0, 0.6],
  [0.5, 0.03, 0.2, 0.58],
  [0.02, 0.5, -0.24, 0.58],
  [0.52, 0.53, 0.38, 0.6],
] as const;

/** Ore without end: a square that repeats, so `size` pixels on it starts again. */
export function oreField(resource: DepositResource, size: number): Picture {
  const cluster = load(depositFile(resource));
  return shrunk(size, size, (x, y) => {
    let under: Pixel = [0, 0, 0, 0];
    for (const [cx, cy, turn, wide] of FIELD) {
      // The nearest of all its repeats.
      const near = (value: number) => ((((value / size + 0.5) % 1) + 1) % 1) - 0.5;
      const [dx, dy] = [near(x - cx * size), near(y - cy * size)];
      if (Math.hypot(dx, dy) > wide * 0.71) continue;
      const scale = CLUSTER / wide;
      const [cos, sin] = [Math.cos(turn) * scale, Math.sin(turn) * scale];
      const over = between(cluster, dx * cos + dy * sin, dy * cos - dx * sin);
      const rest = 1 - over[3] / 255;
      under = [0, 1, 2, 3].map((c) => (over[c] ?? 0) + (under[c] ?? 0) * rest) as Pixel;
    }
    return under;
  });
}
