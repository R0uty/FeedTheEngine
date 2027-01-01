import { describe, expect, test } from 'vitest';
import { WorldCamera } from '../../src/game/camera';
import { startView } from '../../src/game/startView';
import { TILE_SIZE } from '../../src/shared/grid';
import { generateWorld } from '../../src/world/generateWorld';
import { emptyBelt } from './emptyBelt';

/** The smallest window we support, and what the HUD covers of it. */
const WINDOW = { width: 1024, height: 720 };
const HEADER = 56;
const FOOTER = 58;

describe('startView', () => {
  // The seed decides on which side of the Engine the iron lies.
  test.each([1, 2, 3, 4, 5, 6, 7, 8])(
    'shows the Engine, the Core and the first ore for seed %i',
    (seed) => {
      const world = generateWorld(seed);
      const camera = new WorldCamera(world.grid.width * TILE_SIZE, startView(world));
      camera.resize(WINDOW.width, WINDOW.height);
      const from = camera.toWorld(0, HEADER);
      const to = camera.toWorld(WINDOW.width, WINDOW.height - FOOTER);

      let [engineTiles, coreTiles, extractorSites] = [0, 0, 0];
      const usable = (x: number, y: number) => world.depositAt(x, y) === 'iron_ore';
      for (let y = Math.ceil(from.y / TILE_SIZE); y + 1 < to.y / TILE_SIZE; y++) {
        for (let x = Math.ceil(from.x / TILE_SIZE); x + 1 < to.x / TILE_SIZE; x++) {
          const { x: ex, y: ey } = world.engineSite;
          if (x >= ex && x < ex + 8 && y >= ey && y < ey + 8) engineTiles++;
          const { x: cx, y: cy } = world.coreSite;
          if (x >= cx && x < cx + 4 && y >= cy && y < cy + 4) coreTiles++;
          const corners = [
            [x, y],
            [x + 1, y],
            [x, y + 1],
            [x + 1, y + 1],
          ] as const;
          if (corners.every(([ox, oy]) => usable(ox, oy))) extractorSites++;
        }
      }
      expect(engineTiles).toBeGreaterThanOrEqual(16);
      expect(coreTiles).toBeGreaterThanOrEqual(4);
      expect(extractorSites).toBeGreaterThanOrEqual(4);
    },
  );

  test.each([1, 2, 3, 4, 5, 6, 7, 8])('shows the pad and the Core on Rime for seed %i', (seed) => {
    const world = generateWorld(seed, 'frozen');
    const camera = new WorldCamera(world.grid.width * TILE_SIZE, startView(world));
    camera.resize(WINDOW.width, WINDOW.height);
    const from = camera.toWorld(0, HEADER);
    const to = camera.toWorld(WINDOW.width, WINDOW.height - FOOTER);
    for (const site of [world.padSite, world.coreSite]) {
      if (!site) throw new Error('No site');
      expect(site.x * TILE_SIZE).toBeGreaterThan(from.x);
      expect(site.y * TILE_SIZE).toBeGreaterThan(from.y);
      expect((site.x + 4) * TILE_SIZE).toBeLessThan(to.x);
      expect((site.y + 4) * TILE_SIZE).toBeLessThan(to.y);
    }
  });

  test.each([2, 192, 382])('lies between the landing in column %i and the ore on a belt', (x) => {
    const world = emptyBelt({ x, y: 40 }, { item: 'iron_ore', east: -8, south: 6, reach: 3 });
    const view = startView(world);
    // By any name of its column.
    expect(world.grid.across(x * TILE_SIZE, view.x, TILE_SIZE)).toBe(-4 * TILE_SIZE);
    expect(view.y).toBe(43 * TILE_SIZE);
  });

  test.each([
    { east: -60, south: 50 },
    { east: 60, south: -50 },
    { east: 0, south: 30 },
  ])('shows the whole Engine on a belt, however far the ore is: $east, $south', (far) => {
    const world = emptyBelt({ x: 2, y: 62 }, { item: 'iron_ore', ...far, reach: 1 });
    for (const size of [
      { width: 1024, height: 640, interfaceSize: 130 },
      { width: 1024, height: 640, interfaceSize: 100 },
      { width: 1600, height: 900, interfaceSize: 130 },
    ]) {
      // At most, as measured in the browser with every item in the Core and a notice.
      const covered =
        size.interfaceSize === 130 ? { top: 225, bottom: 145 } : { top: 152, bottom: 112 };
      const view = startView(world, size);
      const camera = new WorldCamera(world.grid.width * TILE_SIZE, view);
      camera.resize(size.width, size.height);
      const from = camera.toWorld(0, covered.top);
      const to = camera.toWorld(size.width, size.height - covered.bottom);
      const middle = world.grid.across(view.x, 2 * TILE_SIZE, TILE_SIZE) + view.x;
      expect(middle - 4 * TILE_SIZE).toBeGreaterThanOrEqual(from.x);
      expect(middle + 4 * TILE_SIZE).toBeLessThanOrEqual(to.x);
      expect(58 * TILE_SIZE).toBeGreaterThanOrEqual(from.y);
      expect(66 * TILE_SIZE).toBeLessThanOrEqual(to.y);
      // Towards the ore all the same, if there is room for that.
      if (size.height > 640) expect(Math.sign(view.y - 62 * TILE_SIZE)).toBe(Math.sign(far.south));
    }
  });
});
