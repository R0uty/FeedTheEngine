import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { BUILDINGS } from '../../src/data/buildings';
import { ENGINE_STAGES } from '../../src/data/engine';
import { DEPOSIT_RESOURCES } from '../../src/data/resources';
import { DEPOSIT_PATTERN, GROUND_COLUMNS, GROUND_GAP } from '../../src/game/ground';
import { TILE_SIZE } from '../../src/shared/grid';
import { ITEM_IDS } from '../../src/shared/items';
import { fromCache } from '../../tools/art/png';

interface Sheet {
  image: string;
  frames: { filename: string; frame: { x: number; y: number; w: number; h: number } }[];
}

const { textures } = JSON.parse(readFileSync('public/assets/sprites.json', 'utf8')) as {
  textures: Sheet[];
};
const frames = new Map(
  textures.flatMap(({ image, frames }) =>
    frames.map(({ filename, frame }) => [filename, { image, ...frame }] as const),
  ),
);
const sheets = new Map(
  textures.map(({ image }) => [image, fromCache(readFileSync(`public/assets/${image}`))]),
);

function pixelsOf(name: string): Uint8ClampedArray {
  const frame = frames.get(name);
  const sheet = frame && sheets.get(frame.image);
  if (!sheet) throw new Error(`No picture ${name}`);
  const pixels = new Uint8ClampedArray(frame.w * frame.h * 4);
  for (let y = 0; y < frame.h; y++) {
    const from = ((frame.y + y) * sheet.width + frame.x) * 4;
    pixels.set(sheet.pixels.subarray(from, from + frame.w * 4), y * frame.w * 4);
  }
  return pixels;
}

/** Share of the pixels that clearly differ. */
function difference(one: string, two: string): number {
  const [a, b] = [pixelsOf(one), pixelsOf(two)];
  let count = 0;
  for (let i = 0; i < a.length; i += 4) {
    const apart = [0, 1, 2].reduce(
      (sum, c) => sum + Math.abs((a[i + c] ?? 0) - (b[i + c] ?? 0)),
      0,
    );
    if (apart > 40) count++;
  }
  return count / (a.length / 4);
}

test('every building is as wide as its tiles, and at least as high', () => {
  for (const [type, { size }] of Object.entries(BUILDINGS)) {
    if (type === 'conveyor') continue;
    const own = [...frames].filter(([name]) => name === type || name.startsWith(`${type}-`));
    const pictures = own.filter(([name]) => name !== 'barge-shadow');
    expect(pictures.length, type).toBeGreaterThan(0);
    for (const [name, { w, h }] of pictures) {
      expect(w, name).toBe(size * TILE_SIZE);
      expect(h, name).toBeGreaterThanOrEqual(size * TILE_SIZE);
    }
  }
});

test('a machine at work looks different from a stopped one, and moves', () => {
  const kinds = [
    'extractor',
    'deep_extractor',
    'furnace',
    'assembler',
    'arc_furnace',
    'generator',
    'infernal_generator',
    'heater',
    'ward',
    'maw',
    'demon_forge',
    'gate',
  ];
  for (const type of kinds) {
    // Half a round later than the still picture, or a drill would look the same.
    expect(difference(`${type}-still`, `${type}-3`), type).toBeGreaterThan(0.01);
    expect(difference(`${type}-0`, `${type}-3`), type).toBeGreaterThan(0.002);
  }
  for (const kind of ['normal', 'infernal'])
    expect(difference('soul_forge-still', `soul_forge-${kind}-0`), kind).toBeGreaterThan(0.005);
  expect(difference('soul_forge-normal-0', 'soul_forge-infernal-0')).toBeGreaterThan(0.005);
});

test('no movement jumps where it starts again', () => {
  for (const [type, count] of Object.entries({
    extractor: 12,
    deep_extractor: 12,
    assembler: 16,
    generator: 6,
    maw: 12,
  })) {
    const steps = Array.from({ length: count - 1 }, (_, i) =>
      difference(`${type}-${i}`, `${type}-${i + 1}`),
    );
    expect(difference(`${type}-${count - 1}`, `${type}-0`), type).toBeLessThan(
      Math.max(...steps) * 1.2,
    );
  }
});

test('every level of a Storage and every stage of the Engine has a look of its own', () => {
  for (let level = 1; level < 5; level++)
    expect(difference(`storage-${level - 1}`, `storage-${level}`), `${level}`).toBeGreaterThan(
      0.02,
    );
  for (let stage = 1; stage <= ENGINE_STAGES.length; stage++)
    expect(
      difference(`engine-${stage - 1}-awake`, `engine-${stage}-awake`),
      `${stage}`,
    ).toBeGreaterThan(0.002);
});

describe('conveyors', () => {
  const SHAPES = [1, 2, 3, 4, 5, 6, 7];
  const T = TILE_SIZE;
  /** Colours along one edge of a conveyor: 0 east, 1 south, 2 west, 3 north. */
  const edge = (name: string, side: number) => {
    const pixels = pixelsOf(name);
    return Array.from({ length: T }, (_, i) => {
      const [x, y] = [
        [T - 1, i],
        [i, T - 1],
        [0, i],
        [i, 0],
      ][side] as [number, number];
      return pixels.subarray((y * T + x) * 4, (y * T + x) * 4 + 4);
    });
  };
  /** The part of an edge that is covered. */
  const covered = (name: string, side: number) =>
    edge(name, side).map((pixel) => (pixel[3] ?? 0) > 128);

  test('are open to the front and to every side that feeds them, as wide as each other', () => {
    const open = covered('belt-1-0-0', 0);
    expect(open.filter(Boolean).length).toBeGreaterThan(T * 0.8);
    for (const shape of SHAPES)
      for (let rotation = 0; rotation < 4; rotation++) {
        // The front, the rear, the left and the right.
        const sides = [
          [0, true],
          [2, (shape & 1) > 0],
          [3, (shape & 2) > 0],
          [1, (shape & 4) > 0],
        ] as const;
        for (const [side, feeds] of sides) {
          const name = `belt-${shape}-${rotation}-0`;
          const there = covered(name, (side + rotation) % 4);
          if (feeds) expect(there, `${name}, side ${side}`).toEqual(open);
          else expect(there.filter(Boolean).length, `${name}, side ${side}`).toBe(0);
        }
      }
  });

  test('move all the time, also from the last picture to the first', () => {
    for (const shape of SHAPES) {
      const steps = Array.from({ length: 16 }, (_, i) =>
        difference(`belt-${shape}-0-${i}`, `belt-${shape}-0-${(i + 1) % 16}`),
      );
      expect(Math.min(...steps), `${shape}`).toBeGreaterThan(0.02);
      expect(steps.at(-1), `${shape}`).toBeLessThan(Math.max(...steps.slice(0, -1)) * 1.2);
    }
  });

  test('splitters show where they lead', () => {
    for (let i = 1; i < 4; i++)
      expect(difference('splitter-0', `splitter-${i}`), `${i}`).toBeGreaterThan(0.02);
  });
});

test('no two items look alike, and all can be seen on a conveyor', () => {
  const belt = pixelsOf('belt-1-0-0');
  const middle = ((TILE_SIZE / 2) * TILE_SIZE + TILE_SIZE / 2) * 4;
  ITEM_IDS.forEach((item, i) => {
    const pixels = pixelsOf(`item-${item}`);
    let [covered, apart] = [0, 0];
    for (let at = 0; at < pixels.length; at += 4) {
      if ((pixels[at + 3] ?? 0) < 128) continue;
      covered++;
      const far = [0, 1, 2].reduce(
        (sum, c) => sum + Math.abs((pixels[at + c] ?? 0) - (belt[middle + c] ?? 0)),
        0,
      );
      if (far > 60) apart++;
    }
    expect(covered, item).toBeGreaterThan(80);
    expect(apart / covered, item).toBeGreaterThan(0.4);
    for (const other of ITEM_IDS.slice(i + 1))
      expect(difference(`item-${item}`, `item-${other}`), `${item}, ${other}`).toBeGreaterThan(0.2);
  });
});

test('ore lies on every tile of a deposit, and goes on across the tiles', () => {
  const sheet = fromCache(readFileSync('public/assets/deposits.png'));
  const [T, P] = [TILE_SIZE, DEPOSIT_PATTERN];
  /** Brightness at a place in the endless field of one kind. */
  const at = (kind: number, x: number, y: number) => {
    const [px, py] = [(x + P * T) % (P * T), (y + P * T) % (P * T)];
    const tile = kind * P ** 2 + Math.floor(py / T) * P + Math.floor(px / T);
    const cell = T + 2 * GROUND_GAP;
    const u = (tile % GROUND_COLUMNS) * cell + GROUND_GAP + (px % T);
    const v = Math.floor(tile / GROUND_COLUMNS) * cell + GROUND_GAP + (py % T);
    const i = (v * sheet.width + u) * 4;
    return [0, 1, 2].reduce((sum, c) => sum + (sheet.pixels[i + c] ?? 0), 0);
  };
  DEPOSIT_RESOURCES.forEach((resource, kind) => {
    let [across, within] = [0, 0];
    for (let tile = 0; tile < P ** 2; tile++) {
      const [left, top] = [(tile % P) * T, Math.floor(tile / P) * T];
      let ore = 0;
      for (let y = 0; y < T; y++) {
        for (let x = 0; x < T; x++) if (at(kind, left + x, top + y) > 40) ore++;
        across += Math.abs(at(kind, left - 1, top + y) - at(kind, left, top + y));
        within += Math.abs(at(kind, left + 20, top + y) - at(kind, left + 21, top + y));
      }
      expect(ore / T ** 2, `${resource} ${tile}`).toBeGreaterThan(0.7);
    }
    expect(across, resource).toBeLessThan(within * 1.5);
  });
});
