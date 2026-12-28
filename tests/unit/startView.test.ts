import { describe, expect, test } from 'vitest';
import { extractionRecipe } from '../../src/data/recipes';
import { WorldCamera } from '../../src/game/camera';
import { startView } from '../../src/game/startView';
import { TILE_SIZE } from '../../src/shared/grid';
import { generateWorld } from '../../src/world/generateWorld';

/** The smallest window we support, and what the HUD covers of it. */
const WINDOW = { width: 1024, height: 720 };
const HEADER = 32;
const FOOTER = 58;

describe('startView', () => {
  // The seed decides on which side of the Engine the iron lies.
  test.each([1, 2, 3, 4, 5, 6, 7, 8])('shows the Engine and usable ore for seed %i', (seed) => {
    const world = generateWorld(seed);
    const camera = new WorldCamera(world.size * TILE_SIZE, startView(world));
    camera.resize(WINDOW.width, WINDOW.height);
    const from = camera.toWorld(0, HEADER);
    const to = camera.toWorld(WINDOW.width, WINDOW.height - FOOTER);

    let [engineTiles, extractorSites] = [0, 0];
    const usable = (x: number, y: number) => {
      const deposit = world.depositAt(x, y);
      return deposit !== null && extractionRecipe(deposit) !== null;
    };
    for (let y = Math.ceil(from.y / TILE_SIZE); y + 1 < to.y / TILE_SIZE; y++) {
      for (let x = Math.ceil(from.x / TILE_SIZE); x + 1 < to.x / TILE_SIZE; x++) {
        const { x: ex, y: ey } = world.engineSite;
        if (x >= ex && x < ex + 8 && y >= ey && y < ey + 8) engineTiles++;
        const corners = [
          [x, y],
          [x + 1, y],
          [x, y + 1],
          [x + 1, y + 1],
        ] as const;
        if (corners.every(([cx, cy]) => usable(cx, cy))) extractorSites++;
      }
    }
    expect(engineTiles).toBeGreaterThanOrEqual(16);
    expect(extractorSites).toBeGreaterThanOrEqual(4);
  });
});
