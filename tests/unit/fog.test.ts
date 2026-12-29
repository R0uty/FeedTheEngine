import { expect, test } from 'vitest';
import { fogOf } from '../../src/game/fog';
import { Simulation } from '../../src/simulation/simulation';
import { generateWorld } from '../../src/world/generateWorld';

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
