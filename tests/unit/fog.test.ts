import { afterEach, expect, test, vi } from 'vitest';
import { BEYOND, Dark, fogOf } from '../../src/game/fog';
import { Simulation } from '../../src/simulation/simulation';
import { generateWorld } from '../../src/world/generateWorld';
import { emptyBelt } from './emptyBelt';

afterEach(() => vi.unstubAllGlobals());

test('all that was never in sight is dark, and nothing else but its border', () => {
  const planet = new Simulation({ seed: 4, map: 'round' }).planet('home');
  if (!planet) throw new Error('No home');
  const { world, isSeen } = planet;
  const fog = fogOf(world, isSeen);
  for (let y = 0; y < 256; y++)
    for (let x = 0; x < 256; x++) {
      const dark = fog[y * 256 + x] ?? 0;
      if (world.terrainAt(x, y) === null) expect(dark).toBe(0);
      else if (isSeen(x, y)) expect(dark).toBeLessThan(130);
      else expect(dark).toBeGreaterThan(200);
    }
  expect(fog[128 * 256 + 128]).toBe(0);
});

test('without anything hidden there is none', () => {
  expect(fogOf(generateWorld(1), () => true).some((dark) => dark > 0)).toBe(false);
});

test('the border of what is in sight goes on where a belt meets itself', () => {
  // Dark in the last ten columns.
  const fog = fogOf(emptyBelt(), (x) => x < 374);
  const row = (x: number) => fog[60 * 384 + x] ?? 0;
  expect([0, 1, 2, 3].map(row)).toEqual([373, 372, 371, 370].map(row));
  expect([0, 1, 2, 3].map((x) => row(x) > 0)).toEqual([true, true, true, false]);
});

test('a cap that is never in sight is as dark as such ground', () => {
  const dark = fogOf(emptyBelt(), () => false);
  const alpha = BEYOND[3] * 255;
  expect(Math.min(...dark)).toBeLessThanOrEqual(alpha + 1);
  expect(Math.max(...dark)).toBeGreaterThanOrEqual(alpha);
  // Premultiplied.
  expect(BEYOND[0] / BEYOND[3]).toBeCloseTo(9 / 255);
});

test('the picture of the dark is made anew only when more can be seen', () => {
  // Node has none.
  vi.stubGlobal(
    'ImageData',
    class {
      readonly data: Uint8ClampedArray;
      constructor(width: number, height: number) {
        this.data = new Uint8ClampedArray(width * height * 4);
      }
    },
  );
  const world = generateWorld(1);
  const dark = new Dark(world);
  const at = (x: number, y: number) =>
    Array.from(
      dark.picture.data.subarray(
        (y * world.grid.width + x) * 4,
        (y * world.grid.width + x + 1) * 4,
      ),
    );
  expect(dark.show(world, (x) => x < 20, 'a')).toBe(true);
  expect(at(5, 5)[3]).toBe(0);
  expect(at(30, 5).slice(0, 3)).toEqual([9, 8, 13]);
  expect(at(30, 5)[3]).toBe(fogOf(world, (x) => x < 20)[5 * world.grid.width + 30]);
  expect(dark.show(world, () => true, 'a')).toBe(false);
  expect(at(30, 5)[3]).toBeGreaterThan(200);
  expect(dark.show(world, () => true, 'b')).toBe(true);
  expect(at(30, 5)[3]).toBe(0);
});
