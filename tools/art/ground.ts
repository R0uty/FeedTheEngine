import { hash } from '../../src/world/noise.ts';
import { DEPOSIT_RESOURCES } from '../../src/data/resources.ts';
import {
  BLOBS,
  DEPOSIT_VARIANTS,
  GROUND_COLUMNS,
  GROUND_GAP,
  GROUND_PATTERN,
  PAINTED_PATTERN,
} from '../../src/game/ground.ts';
import { noise, render, type Part, type Picture, type Vec } from './solid.ts';
import { DEPOSITS } from './sprites.ts';

// The ground: large patterns that repeat every four tiles, the borders between kinds of ground, and
// the deposits. src/game/ground.ts decides which tile goes where.

const T = 64;
const CELL = T + 2 * GROUND_GAP;
const PERIOD = T * GROUND_PATTERN;

type Surface = (x: number, y: number) => { color: Vec; height: number; glow?: number };

/** Noise that repeats after four tiles. `scale` has to divide them evenly. */
const soft = (x: number, y: number, scale: number, seed: number) =>
  noise(x / scale, y / scale, seed, PERIOD / scale);
const layered = (x: number, y: number, scale: number, seed: number) =>
  soft(x, y, scale, seed) * 0.5 +
  soft(x, y, scale / 2, seed + 7) * 0.3 +
  soft(x, y, scale / 4, seed + 13) * 0.2;
const mix = (a: Vec, b: Vec, t: number): Vec => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** Broken plates: how far a place is from the nearest crack, and a number for its plate. */
function plates(x: number, y: number, size: number, seed: number): [number, number] {
  const count = PERIOD / size;
  // Ragged rather than straight cracks.
  const px = (x + (soft(x, y, 8, seed + 50) - 0.5) * 9) / size;
  const py = (y + (soft(x, y, 8, seed + 60) - 0.5) * 9) / size;
  let [first, second, plate] = [9, 9, 0];
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      const [cx, cy] = [Math.floor(px) + i, Math.floor(py) + j];
      const [wx, wy] = [((cx % count) + count) % count, ((cy % count) + count) % count];
      const at = (salt: number) => (hash(seed, wx * 64 + wy, salt) % 1000) / 1000;
      const distance = Math.hypot(cx + at(1) - px, cy + at(2) - py);
      if (distance < first) [first, second, plate] = [distance, first, at(3)];
      else if (distance < second) second = distance;
    }
  }
  return [(second - first) * size, plate];
}

const ash: Surface = (x, y) => {
  // Nothing here may catch the eye, or it would show that the pattern repeats.
  const dune = layered(x, y, 64, 1);
  const grain = soft(x, y, 2, 3);
  const [edge, pebble] = plates(x, y, 16, 21);
  const stone = pebble > 0.86 ? Math.min(Math.max(edge - 7, 0) / 3, 1) : 0;
  const color = mix([37, 35, 37], [50, 47, 48], dune * 0.7 + grain * 0.3);
  return { color: mix(color, [60, 56, 57], stone), height: dune * 9 + grain * 0.8 + stone * 3 };
};

const rock: Surface = (x, y) => {
  const [crack, plate] = plates(x, y, 32, 11);
  const grain = layered(x, y, 16, 12);
  const edge = Math.min(crack / 5, 1);
  const shade = 0.72 + plate * 0.3 + grain * 0.35;
  return {
    color: mix([24, 22, 23], [70, 65, 66], edge * shade * 0.85),
    height: edge * 5 + plate * 4 + grain * 4,
  };
};

const lava: Surface = (x, y) => {
  const [crack, plate] = plates(x, y, 32, 31);
  const flow = layered(x, y, 32, 33);
  const width = 2.5 + flow * 8;
  const heat = Math.max(1 - crack / width, 0);
  const crust = mix([25, 19, 19], [47, 34, 31], flow * 0.6 + plate * 0.4);
  const hot = mix([112, 34, 10], [226, 122, 42], Math.min(heat * 1.25, 1));
  const t = Math.min(heat * 3, 1);
  return { color: mix(crust, hot, t), height: 7 * (1 - t) + flow * 3, glow: t };
};

const snow: Surface = (x, y) => {
  const drift = layered(x, y, 64, 201);
  const grain = soft(x, y, 2, 203);
  // Long low waves, as the wind leaves them.
  const wave = soft(x, y * 1, 32, 205);
  const color = mix([86, 92, 101], [116, 122, 130], drift * 0.75 + grain * 0.25);
  return { color, height: drift * 11 + wave * 5 + grain * 0.5 };
};

const ice: Surface = (x, y) => {
  const [crack, plate] = plates(x, y, 32, 211);
  const [fine] = plates(x, y, 16, 213);
  const depth = layered(x, y, 32, 215);
  const line = Math.max(1 - crack / 1.6, 0) + Math.max(1 - fine / 0.9, 0) * 0.3;
  const body = mix([42, 56, 70], [74, 92, 106], depth * 0.7 + plate * 0.3);
  return { color: mix(body, [142, 158, 168], Math.min(line, 1) * 0.6), height: plate * 3 };
};

const chasm: Surface = (x, y) => {
  const [crack, plate] = plates(x, y, 64, 221);
  const deep = layered(x, y, 32, 223);
  const ledge = Math.max(1 - crack / 9, 0) * deep;
  return { color: mix([9, 11, 16], [30, 38, 49], ledge + plate * 0.12), height: deep * 3 };
};

/** Colour of a surface with light from the north-west. */
function lit(surface: Surface, x: number, y: number): Vec {
  const { color, height, glow = 0 } = surface(x, y);
  const slope = height * 2 - surface(x + 1, y).height - surface(x, y + 1).height;
  const light = Math.min(Math.max(1 - slope * 0.13, 0.55), 1.5);
  return color.map((c) => c * (light * (1 - glow) + glow)) as unknown as Vec;
}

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

/** Ash, rock and lava, then snow, ice and chasm, sixteen tiles each. */
export function groundSheet(): Picture {
  const sheet = picture(GROUND_COLUMNS, 8);
  [ash, rock, lava, snow, ice, chasm].forEach((surface, kind) => {
    for (let i = 0; i < GROUND_PATTERN ** 2; i++) {
      const [px, py] = [(i % GROUND_PATTERN) * T, Math.floor(i / GROUND_PATTERN) * T];
      paint(sheet, i, kind, (x, y) => [...lit(surface, px + x, py + y), 255]);
    }
  });
  return sheet;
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
      return [44 * stone, 41 * stone, 42 * stone, Math.min(150 - d * 14, 255)];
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
  const count = PAINTED_PATTERN ** 2;
  const sheet = picture(GROUND_COLUMNS, (pictures.length * count) / GROUND_COLUMNS);
  pictures.forEach(({ width, pixels }, kind) => {
    for (let i = 0; i < count; i++) {
      const index = kind * count + i;
      const [px, py] = [(i % PAINTED_PATTERN) * T, Math.floor(i / PAINTED_PATTERN) * T];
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
 * Corruption: the ground splits and something red shows in the cracks. Clear in between, so that ash,
 * rock and rubble stay visible. Sixteen whole tiles, then the borders.
 */
export function corruptionSheet(): Picture {
  const sheet = picture(GROUND_COLUMNS, 4);
  const skin = (x: number, y: number) => {
    const [crack, plate] = plates(x, y, 32, 121);
    const [vein] = plates(x, y, 16, 131);
    const flow = layered(x, y, 32, 125);
    const wide = Math.max(1 - crack / (1 + flow * 4.5), 0);
    const thin = Math.max(1 - vein / 1.4, 0) * Math.max(flow - 0.42, 0) * 2.2;
    const red = Math.min(wide * 1.3 + thin, 1);
    return { red, color: mix([19, 9, 12], [148, 24, 30], red), plate, flow };
  };
  for (let i = 0; i < GROUND_PATTERN ** 2; i++) {
    const [px, py] = [(i % GROUND_PATTERN) * T, Math.floor(i / GROUND_PATTERN) * T];
    paint(sheet, i, 0, (x, y) => {
      const { red, color, plate, flow } = skin(px + x, py + y);
      return [...color, 255 * Math.min(0.42 + plate * 0.1 + flow * 0.18 + red * 0.5, 1)];
    });
  }
  // Repeats every tile, so that neighbouring borders meet.
  const ragged = (x: number, y: number) =>
    noise(x / 8, y / 8, 140, 8) * 0.6 + noise(x / 4, y / 4, 143, 16) * 0.4;
  BLOBS.forEach((mask, i) => {
    const index = GROUND_PATTERN ** 2 + i;
    paint(sheet, index % GROUND_COLUMNS, Math.floor(index / GROUND_COLUMNS), (x, y) => {
      const far = inward(mask, x, y) / (12 + ragged(x, y) * 44);
      const vein = Math.max(1 - Math.abs(ragged(x + 5, y + 9) - 0.5) * 16, 0);
      return [
        ...mix([19, 9, 12], [120, 22, 27], vein * 0.8),
        255 * Math.max(1 - far, 0) * (0.62 + vein * 0.3),
      ];
    });
  });
  return sheet;
}

/** Chunks of ore half sunk into dark ground, four pictures for each kind and four kinds in a row. */
export function depositsSheet(): Picture {
  const sheet = picture(GROUND_COLUMNS, 2);
  DEPOSIT_RESOURCES.forEach((resource, kind) => {
    for (let variant = 0; variant < DEPOSIT_VARIANTS; variant++) {
      const seed = kind * 10 + variant;
      const roll = (i: number, salt: number) => (hash(seed, i, salt) % 1000) / 1000;
      const parts: Part[] = [];
      for (let i = 0; i < 5; i++) {
        // One in each corner and one in the middle.
        const [column, row] = i === 4 ? [0.5, 0.5] : [i % 2, Math.floor(i / 2)];
        const [x, y] = [16 + column * 32 + roll(i, 1) * 8 - 4, 17 + row * 32 + roll(i, 2) * 8 - 4];
        const size = 0.85 + roll(i, 3) * 0.5;
        for (const lump of DEPOSITS[resource]) {
          const [x0, y0, z0, x1, y1, z1] = lump.bounds;
          parts.push({
            material: lump.material,
            bounds: [
              x + (x0 - 12) * size,
              y + (y0 - 12) * size,
              z0 * size - 2,
              x + (x1 - 12) * size,
              y + (y1 - 12) * size,
              z1 * size - 2,
            ],
            distance: (px, py, pz) =>
              lump.distance((px - x) / size + 12, (py - y) / size + 12, (pz + 2) / size) * size,
          });
        }
      }
      const chunks = render({ parts }, T, T, 0);
      const tile = kind * DEPOSIT_VARIANTS + variant;
      paint(sheet, tile % GROUND_COLUMNS, Math.floor(tile / GROUND_COLUMNS), (x, y) => {
        const at = (y * T + x) * 4;
        const cover = (chunks.pixels[at + 3] ?? 0) / 255;
        // Darker soil, up to the exact border of the deposit.
        const soil = 0.42 + noise(x / 8, y / 8, seed, 8) * 0.3;
        const alpha = cover + soil * (1 - cover);
        const own = [0, 1, 2].map(
          (c) => ((chunks.pixels[at + c] ?? 0) * cover + 15 * soil * (1 - cover)) / alpha,
        );
        return [...own, alpha * 255];
      });
    }
  });
  return sheet;
}
