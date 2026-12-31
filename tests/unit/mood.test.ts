import { describe, expect, it } from 'vitest';
import { ambientColour, flakes, haze, lavaLights } from '../../src/game/mood';
import { TILE_SIZE } from '../../src/shared/grid';
import type { Terrain, WorldMap } from '../../src/world/generateWorld';
import { makeGrid } from '../../src/world/grid';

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
