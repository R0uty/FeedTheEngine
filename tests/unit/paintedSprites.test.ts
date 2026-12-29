import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { BUILDINGS } from '../../src/data/buildings';
import { ENGINE_STAGES } from '../../src/data/engine';
import { TILE_SIZE } from '../../src/shared/grid';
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
