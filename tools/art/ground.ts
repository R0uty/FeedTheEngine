import { DEPOSIT_RESOURCES } from '../../src/data/resources.ts';
import {
  BLOBS,
  DEPOSIT_PATTERN,
  GROUND_COLUMNS,
  GROUND_GAP,
  GROUND_PATTERN,
} from '../../src/game/ground.ts';
import { CORRUPTION_FILE, load, oreField } from './paintedItems.ts';
import { noise, type Picture, type Vec } from './solid.ts';

// The ground: large painted patterns that repeat, the borders between kinds of ground, and
// the deposits. src/game/ground.ts decides which tile goes where.

const T = 64;
const CELL = T + 2 * GROUND_GAP;

const mix = (a: Vec, b: Vec, t: number): Vec => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

function picture(columns: number, rows: number): Picture {
  const [width, height] = [columns * CELL, rows * CELL];
  return { width, height, pixels: new Uint8ClampedArray(width * height * 4) };
}

function paint(
  into: Picture,
  column: number,
  row: number,
  color: (x: number, y: number) => readonly number[],
): void {
  const inside = (value: number) => Math.min(Math.max(value - GROUND_GAP, 0), T - 1);
  for (let y = 0; y < CELL; y++)
    for (let x = 0; x < CELL; x++) {
      const at = (row * CELL + y) * into.width + column * CELL + x;
      into.pixels.set(color(inside(x), inside(y)), at * 4);
    }
}

/** How far a place in a tile is from the nearest neighbour in the mask. */
function inward(mask: number, x: number, y: number): number {
  const [px, py] = [x + 0.5, y + 0.5];
  const sides = [py, T - px, T - py, px];
  const corners = [
    Math.hypot(T - px, py),
    Math.hypot(T - px, T - py),
    Math.hypot(px, T - py),
    Math.hypot(px, py),
  ];
  let nearest = 99;
  sides.forEach((distance, i) => {
    if (mask & (1 << i)) nearest = Math.min(nearest, distance);
  });
  corners.forEach((distance, i) => {
    if (mask & (16 << i)) nearest = Math.min(nearest, distance);
  });
  return nearest;
}

/**
 * Borders within rock, within lava, and the light of lava on what lies beside it. Then the same three
 * for ice and chasms, which take light away instead.
 */
export function bordersSheet(): Picture {
  const sheet = picture(GROUND_COLUMNS, 32);
  // Repeats every tile, so that neighbouring borders meet.
  const ragged = (x: number, y: number, seed: number) =>
    noise(x / 8, y / 8, seed, 8) * 0.65 + noise(x / 4, y / 4, seed + 3, 16) * 0.35;
  const spot = (index: number) =>
    [index % GROUND_COLUMNS, Math.floor(index / GROUND_COLUMNS)] as const;
  BLOBS.forEach((mask, i) => {
    // Rubble at the foot of the rock, on the lower ground.
    paint(sheet, ...spot(1 + i), (x, y) => {
      const d = inward(mask, x, y) - ragged(x, y, 70) * 17;
      if (d >= 0) return [0, 0, 0, Math.max(110 - d * 12, 0)];
      const stone = 0.5 + noise(x / 4, y / 4, 75, 16) * 0.75;
      return [60 * stone, 57 * stone, 56 * stone, Math.min(150 - d * 14, 255)];
    });
    paint(sheet, ...spot(1 + BLOBS.length + i), (x, y) => {
      const d = inward(mask, x, y) - ragged(x, y, 80) * 13;
      if (d < 0) {
        const bank = 0.5 + ragged(x, y, 90) * 0.7;
        return [40 * bank, 32 * bank, 31 * bank, 255];
      }
      return d < 7 ? [255, 176 - d * 9, 84 - d * 8, 215 - d * 30] : [0, 0, 0, 0];
    });
    paint(sheet, ...spot(1 + BLOBS.length * 2 + i), (x, y) => {
      const near = Math.max(1 - inward(mask, x, y) / 56, 0);
      return [230, 92, 28, near * near * 105];
    });
    // Snow blown against the ice.
    paint(sheet, ...spot(1 + BLOBS.length * 3 + i), (x, y) => {
      const d = inward(mask, x, y) - ragged(x, y, 230) * 20;
      if (d >= 0) return [20, 28, 38, Math.max(70 - d * 9, 0)];
      const shade = 0.86 + ragged(x, y, 233) * 0.2;
      return [142 * shade, 149 * shade, 157 * shade, Math.min(120 - d * 14, 235)];
    });
    // The lip of a chasm breaks off, and its wall falls away into the dark.
    paint(sheet, ...spot(1 + BLOBS.length * 4 + i), (x, y) => {
      const d = inward(mask, x, y) - ragged(x, y, 240) * 14;
      if (d < 0) {
        const shade = 0.75 + ragged(x, y, 243) * 0.35;
        return [118 * shade, 126 * shade, 135 * shade, 255];
      }
      const wall = Math.max(1 - d / 24, 0);
      return [52, 70, 86, 235 * wall ** 1.6];
    });
    paint(sheet, ...spot(1 + BLOBS.length * 5 + i), (x, y) => {
      const near = Math.max(1 - inward(mask, x, y) / 30, 0);
      return [14, 20, 28, near * near * 120];
    });
  });
  return sheet;
}

/** Low ground, high ground and what nothing stands on, from painted pictures of the whole pattern. */
export function paintedGroundSheet(pictures: readonly Picture[]): Picture {
  const count = GROUND_PATTERN ** 2;
  const sheet = picture(GROUND_COLUMNS, (pictures.length * count) / GROUND_COLUMNS);
  pictures.forEach(({ width, pixels }, kind) => {
    for (let i = 0; i < count; i++) {
      const index = kind * count + i;
      const [px, py] = [(i % GROUND_PATTERN) * T, Math.floor(i / GROUND_PATTERN) * T];
      paint(sheet, index % GROUND_COLUMNS, Math.floor(index / GROUND_COLUMNS), (x, y) => {
        const at = ((py + y) * width + px + x) * 4;
        return [...pixels.subarray(at, at + 4)];
      });
    }
  });
  return sheet;
}

/** Borders of the green planet: rubble at the foot of rock, the shore, and damp soil beside water. */
export function greenBordersSheet(): Picture {
  const sheet = picture(GROUND_COLUMNS, 9);
  // Repeats every tile, so that neighbouring borders meet.
  const ragged = (x: number, y: number, seed: number) =>
    noise(x / 8, y / 8, seed, 8) * 0.65 + noise(x / 4, y / 4, seed + 3, 16) * 0.35;
  const spot = (index: number) =>
    [index % GROUND_COLUMNS, Math.floor(index / GROUND_COLUMNS)] as const;
  BLOBS.forEach((mask, i) => {
    paint(sheet, ...spot(1 + i), (x, y) => {
      const d = inward(mask, x, y) - ragged(x, y, 70) * 17;
      if (d >= 0) return [0, 0, 0, Math.max(100 - d * 11, 0)];
      const stone = 0.55 + noise(x / 4, y / 4, 75, 16) * 0.75;
      return [58 * stone, 60 * stone, 48 * stone, Math.min(150 - d * 14, 255)];
    });
    // A muddy bank, a pale line where the water meets it, then shallows.
    paint(sheet, ...spot(1 + BLOBS.length + i), (x, y) => {
      const d = inward(mask, x, y) - ragged(x, y, 80) * 15;
      if (d < 0) {
        const mud = 0.6 + ragged(x, y, 90) * 0.7;
        return [58 * mud, 52 * mud, 36 * mud, 255];
      }
      const line = Math.max(1 - Math.abs(d - 2.5) / 2.5, 0) * 0.8;
      const shallow = Math.max(1 - d / 20, 0) * 0.75;
      return [...mix([44, 84, 78], [122, 148, 134], line), 255 * Math.max(shallow, line)];
    });
    paint(sheet, ...spot(1 + BLOBS.length * 2 + i), (x, y) => {
      const near = Math.max(1 - inward(mask, x, y) / 34, 0);
      return [16, 17, 10, near * near * 120];
    });
  });
  return sheet;
}

/**
 * Corruption: dark skin with something red in its cracks. Half clear in between, so that the ground
 * stays visible. A whole pattern of tiles, then the borders. The last row is empty: sheets have sides
 * that are powers of two, or the renderer makes no smaller copies of them.
 */
export function corruptionSheet(): Picture {
  const sheet = picture(GROUND_COLUMNS, 8);
  const source = load(CORRUPTION_FILE);
  const count = GROUND_PATTERN ** 2;
  for (let i = 0; i < count; i++) {
    const [px, py] = [(i % GROUND_PATTERN) * T, Math.floor(i / GROUND_PATTERN) * T];
    paint(sheet, i % GROUND_COLUMNS, Math.floor(i / GROUND_COLUMNS), (x, y) => {
      const at = ((py + y) * source.width + px + x) * 4;
      const [r = 0, g = 0, b = 0] = source.pixels.subarray(at, at + 3);
      const red = Math.min(Math.max((r - Math.max(g, b) - 16) / 50, 0), 1);
      const skin: Vec = [r * 0.7, g * 0.6, b * 0.65];
      return [...mix(skin, [156, 25, 31], red * 0.85), 255 * (0.6 + red * 0.35)];
    });
  }
  // Repeats every tile, so that neighbouring borders meet.
  const ragged = (x: number, y: number) =>
    noise(x / 8, y / 8, 140, 8) * 0.6 + noise(x / 4, y / 4, 143, 16) * 0.4;
  BLOBS.forEach((mask, i) => {
    const index = count + i;
    paint(sheet, index % GROUND_COLUMNS, Math.floor(index / GROUND_COLUMNS), (x, y) => {
      const far = inward(mask, x, y) / (12 + ragged(x, y) * 44);
      const vein = Math.max(1 - Math.abs(ragged(x + 5, y + 9) - 0.5) * 16, 0);
      return [
        ...mix([28, 14, 18], [120, 22, 27], vein * 0.8),
        255 * Math.max(1 - far, 0) * (0.6 + vein * 0.3),
      ];
    });
  });
  return sheet;
}

/** Ore half sunk into dark ground, a whole pattern of tiles for each kind. The last row is empty. */
export function depositsSheet(): Picture {
  const sheet = picture(GROUND_COLUMNS, 8);
  DEPOSIT_RESOURCES.forEach((resource, kind) => {
    const field = oreField(resource, DEPOSIT_PATTERN * T);
    for (let i = 0; i < DEPOSIT_PATTERN ** 2; i++) {
      const [px, py] = [(i % DEPOSIT_PATTERN) * T, Math.floor(i / DEPOSIT_PATTERN) * T];
      const tile = kind * DEPOSIT_PATTERN ** 2 + i;
      paint(sheet, tile % GROUND_COLUMNS, Math.floor(tile / GROUND_COLUMNS), (x, y) => {
        const at = ((py + y) * field.width + px + x) * 4;
        const cover = (field.pixels[at + 3] ?? 0) / 255;
        // Darker soil, up to the exact border of the deposit.
        const soil = 0.9;
        const alpha = cover + soil * (1 - cover);
        const own = [0, 1, 2].map(
          (c) => ((field.pixels[at + c] ?? 0) * cover + 9 * soil * (1 - cover)) / alpha,
        );
        return [...own, alpha * 255];
      });
    }
  });
  return sheet;
}
