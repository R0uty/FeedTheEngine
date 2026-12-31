import { describe, expect, it } from 'vitest';
import {
  ambientColour,
  beltFlakes,
  beltHaze,
  closeness,
  flakes,
  haze,
  lavaLights,
  type Speck,
} from '../../src/game/mood';
import { TILE_SIZE } from '../../src/shared/grid';
import type { Terrain, WorldMap } from '../../src/world/generateWorld';
import { gridOf, makeGrid } from '../../src/world/grid';

const parts = (colour: number) => [colour >> 16, (colour >> 8) & 255, colour & 255];
const view = { x: 300, y: -200, width: 1600, height: 900 };

/** Six by six tiles of ash with lava where told. */
function worldWith(...lava: [number, number][]): WorldMap {
  const terrainAt = (x: number, y: number): Terrain | null => {
    if (x < 0 || y < 0 || x >= 6 || y >= 6) return null;
    return lava.some(([lx, ly]) => lx === x && ly === y) ? 'lava' : 'ash';
  };
  return { grid: makeGrid(6, 6, false), terrainAt } as Partial<WorldMap> as WorldMap;
}

describe('the light', () => {
  it('leaves enough to read the factory by, and more with calmer effects', () => {
    for (const scenery of ['cinder', 'green', 'rime'] as const) {
      const normal = parts(ambientColour(scenery, false));
      const calm = parts(ambientColour(scenery, true));
      normal.forEach((value, i) => {
        expect(value).toBeGreaterThan(0.5 * 255);
        expect(calm[i]).toBeGreaterThan(value);
        expect(calm[i]).toBeLessThanOrEqual(255);
      });
    }
  });

  it('comes from the middle of the lava, and only from lava', () => {
    expect(lavaLights(worldWith())).toEqual([]);
    const [light, ...others] = lavaLights(worldWith([3, 4], [4, 4]));
    expect(others).toEqual([]);
    expect(light).toMatchObject({ x: 4 * TILE_SIZE, y: 4.5 * TILE_SIZE });
  });

  it('is stronger for more lava', () => {
    const [few] = lavaLights(worldWith([0, 0]));
    const [many] = lavaLights(worldWith([0, 0], [1, 0], [2, 0], [0, 1], [1, 1]));
    expect(many?.strength).toBeGreaterThan(few?.strength ?? 1);
  });
});

describe('ash and smoke in the air', () => {
  it('stand still in a pause and drift with time', () => {
    expect(flakes(view, 500, 1, 20)).toEqual(flakes(view, 500, 1, 20));
    expect(flakes(view, 501, 1, 20)).not.toEqual(flakes(view, 500, 1, 20));
    expect(haze(view, 600, 5)).not.toEqual(haze(view, 500, 5));
  });

  it('stay around what is in view, however late it is', () => {
    for (const { x, y } of flakes(view, 5_000_000, 1, 50)) {
      expect(x).toBeGreaterThanOrEqual(view.x - 40);
      expect(x).toBeLessThanOrEqual(view.x + view.width + 40);
      expect(y).toBeGreaterThanOrEqual(view.y - 40);
      expect(y).toBeLessThanOrEqual(view.y + view.height + 40);
    }
  });

  it('stay with the ground when the camera moves a little', () => {
    const before = flakes(view, 500, 1, 50);
    const after = flakes({ ...view, x: view.x + 10 }, 500, 1, 50);
    const same = after.filter(({ x }, i) => Math.abs(x - (before[i]?.x ?? 0)) < 1e-6);
    expect(same.length).toBeGreaterThan(40);
  });
});

describe('ash and smoke around a ball', () => {
  const grid = gridOf('belt');
  const AROUND = grid.width * TILE_SIZE;
  const MIDDLE = 62 * TILE_SIZE;
  /** Where flakes can be seen within 600 pixels of a place, by any name of the column. */
  const near = (specks: Speck[], x: number) =>
    specks
      .map((speck) => ({ ...speck, x: grid.across(x, speck.x, TILE_SIZE) }))
      .filter((speck) => Math.abs(speck.x) < 600 && Math.abs(speck.y - MIDDLE) < 600)
      .toSorted((a, b) => a.x - b.x);

  it('stay where they are while the view goes over the line where the belt meets itself', () => {
    const before = near(beltFlakes({ x: AROUND - 1, y: MIDDLE }, 2000, 500, 1), 0);
    const after = near(beltFlakes({ x: 1, y: MIDDLE }, 2000, 500, 1), 0);
    expect(before.length).toBeGreaterThan(20);
    expect(after).toHaveLength(before.length);
    after.forEach((speck, i) => {
      expect(speck.x).toBeCloseTo(before[i]?.x ?? NaN, 6);
      expect(speck.y).toBeCloseTo(before[i]?.y ?? NaN, 6);
      expect(speck.alpha).toBeCloseTo(before[i]?.alpha ?? NaN, 9);
    });
  });

  it('do not jump while the view comes closer', () => {
    // Where the squares in which they repeat change their size.
    const change = AROUND / 1.25 / 2 ** 3;
    const at = { x: 5000, y: MIDDLE };
    const [wide, close] = [change * 1.0001, change * 0.9999].map((across) =>
      near(beltFlakes(at, across, 500, 1), at.x).filter(({ alpha }) => alpha > 0.001),
    );
    expect(wide?.length).toBeGreaterThan(20);
    expect(close?.map(({ x }) => x.toFixed(3))).toEqual(wide?.map(({ x }) => x.toFixed(3)));
  });

  it('are close to the ground, and gone from afar', () => {
    expect([1000, 5000, 7000, 9000, 20_000].map(closeness)).toEqual([1, 1, 0.5, 0, 0]);
    expect(beltFlakes({ x: 0, y: 0 }, 9500, 0, 1)).toEqual([]);
  });

  it('drift around the whole planet and never break off at its edges', () => {
    const banks = beltHaze(12_345);
    for (const { x, alpha } of banks) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(AROUND);
      expect(alpha).toBeGreaterThanOrEqual(0);
    }
    const eighths = new Set(banks.map(({ x }) => Math.floor((x / AROUND) * 8)));
    expect(eighths.size).toBe(8);
    // They begin again at the other edge, where nobody may see it.
    const all = Array.from({ length: 100 }, (_, i) => beltHaze(i * 1000)).flat();
    const [first, last] = [-700, 124 * TILE_SIZE + 700];
    const atEdges = all.filter(({ y }) => Math.min(y - first, last - y) < 10);
    expect(atEdges.length).toBeGreaterThan(20);
    expect(Math.max(...atEdges.map(({ alpha }) => alpha))).toBeLessThan(0.02);
  });
});
