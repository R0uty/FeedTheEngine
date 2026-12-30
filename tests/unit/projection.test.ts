import { describe, expect, it } from 'vitest';
import { WorldCamera, ZOOM_LEVELS } from '../../src/game/camera';
import { canvasSize, toScreen, type Projection } from '../../src/game/render/projection';

describe('projection', () => {
  it.each(ZOOM_LEVELS)('agrees with the camera at zoom %s, there and back', (zoom) => {
    const camera = new WorldCamera(64 * 200);
    camera.resize(1281, 719);
    camera.show({ x: 4321.5, y: 6007.25, zoom });
    const { x: left, y: top } = camera.toWorld(0, 0);
    const projection: Projection = { left, top, zoom, width: 1281, height: 719, ratio: 1.5 };
    for (const [screenX, screenY] of [
      [0, 0],
      [1281, 719],
      [17, 503],
    ] as const) {
      const world = camera.toWorld(screenX, screenY);
      const screen = toScreen(projection, world.x, world.y);
      expect(screen.x).toBeCloseTo(screenX, 8);
      expect(screen.y).toBeCloseTo(screenY, 8);
      const back = camera.toWorld(screen.x, screen.y);
      expect(back.x).toBeCloseTo(world.x, 8);
      expect(back.y).toBeCloseTo(world.y, 8);
    }
  });

  it('gives the canvas whole pixels', () => {
    const projection = { left: 0, top: 0, zoom: 1, width: 1281, height: 719, ratio: 1.5 };
    expect(canvasSize(projection)).toEqual({ width: 1922, height: 1079 });
  });
});
