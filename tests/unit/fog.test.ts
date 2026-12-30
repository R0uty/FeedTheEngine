import { afterEach, expect, test, vi } from 'vitest';
import { Dark, fogOf } from '../../src/game/fog';
import { Simulation } from '../../src/simulation/simulation';
import { generateWorld } from '../../src/world/generateWorld';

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
    Array.from(dark.picture.data.subarray((y * world.size + x) * 4, (y * world.size + x + 1) * 4));
  expect(dark.show(world, (x) => x < 20, 'a')).toBe(true);
  expect(at(5, 5)[3]).toBe(0);
  expect(at(30, 5).slice(0, 3)).toEqual([9, 8, 13]);
  expect(at(30, 5)[3]).toBe(fogOf(world, (x) => x < 20)[5 * world.size + 30]);
  expect(dark.show(world, () => true, 'a')).toBe(false);
  expect(at(30, 5)[3]).toBeGreaterThan(200);
  expect(dark.show(world, () => true, 'b')).toBe(true);
  expect(at(30, 5)[3]).toBe(0);
});
