import { describe, expect, test } from 'vitest';
import { WorldCamera, ZOOM_LEVELS } from '../../src/game/camera';

const WORLD = 16384;

function setup(width = 1280, height = 720) {
  const camera = new WorldCamera(WORLD);
  camera.resize(width, height);
  return camera;
}

describe('WorldCamera', () => {
  test('starts in the middle of the world at 1x', () => {
    const camera = setup();
    expect(camera.zoom).toBe(1);
    expect(camera.toWorld(640, 360)).toEqual({ x: 8192, y: 8192 });
    expect(camera.toWorld(0, 0)).toEqual({ x: 8192 - 640, y: 8192 - 360 });
  });

  test('zooming keeps the world point under the pointer', () => {
    const camera = setup();
    const before = camera.toWorld(200, 600);
    for (const steps of [-1, -1, 1, 1, 1]) {
      camera.step(steps, 200, 600);
      const after = camera.toWorld(200, 600);
      expect(after.x).toBeCloseTo(before.x, 6);
      expect(after.y).toBeCloseTo(before.y, 6);
    }
    expect(camera.zoom).toBe(2);
  });

  test('the wheel zooms in whole steps, however small its turns are', () => {
    const camera = setup();
    // A notch of a mouse.
    camera.scroll(-100, 0, 0);
    expect(camera.zoom).toBe(2);
    camera.scroll(100, 0, 0);
    // A trackpad. Turning back begins anew.
    for (const turn of [30, 19, -30, 30, 19]) camera.scroll(turn, 0, 0);
    expect(camera.zoom).toBe(1);
    camera.scroll(1, 0, 0);
    expect(camera.zoom).toBe(0.5);
  });

  test('zoom stops at the first and last level', () => {
    const camera = setup();
    for (let i = 0; i < 10; i++) camera.step(-1, 0, 0);
    expect(camera.zoom).toBe(ZOOM_LEVELS[0]);
    for (let i = 0; i < 10; i++) camera.step(1, 0, 0);
    expect(camera.zoom).toBe(ZOOM_LEVELS.at(-1));
  });

  test('panning moves the world by the same number of screen pixels at any zoom', () => {
    const camera = setup();
    camera.step(-1, 640, 360);
    const before = camera.toWorld(300, 300);
    camera.pan(50, -20);
    const after = camera.toWorld(250, 320);
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.y).toBeCloseTo(before.y, 6);
  });

  test.each(ZOOM_LEVELS)('at %dx it stops 96 screen pixels past the edge', (zoom) => {
    const camera = setup();
    camera.step(ZOOM_LEVELS.indexOf(zoom) - ZOOM_LEVELS.indexOf(1), 640, 360);
    camera.pan(-1e6, -1e6);
    expect(camera.toWorld(96, 96)).toEqual({ x: 0, y: 0 });
    camera.pan(1e6, 1e6);
    expect(camera.toWorld(1280 - 96, 720 - 96)).toEqual({ x: WORLD, y: WORLD });
  });

  test('a view larger than the world is centred', () => {
    const camera = setup(8000, 720);
    camera.step(-5, 0, 0);
    camera.pan(500, 0);
    expect(camera.toWorld(4000, 0).x).toBe(WORLD / 2);
  });

  test('looks at a view it is shown, and gives it back', () => {
    const camera = setup();
    const before = camera.view;
    camera.show({ x: 5000, y: 6000, zoom: 0.5 });
    expect(camera.view).toEqual({ x: 5000, y: 6000, zoom: 0.5 });
    camera.show(before);
    expect(camera.view).toEqual(before);
    // Never past the edge.
    camera.show({ x: 0, y: 0, zoom: 1 });
    expect(camera.toWorld(96, 96)).toEqual({ x: 0, y: 0 });
  });

  test('resizing keeps the centre and stays inside the limits', () => {
    const camera = setup();
    camera.resize(800, 600);
    expect(camera.toWorld(400, 300)).toEqual({ x: 8192, y: 8192 });
    camera.pan(-1e6, 0);
    camera.resize(1600, 600);
    expect(camera.toWorld(96, 0).x).toBe(0);
  });

  describe('with a planet to be seen from afar', () => {
    const start = { x: 3000, y: 4000, zoom: 0.5 } as const;
    const round = () => {
      const camera = new WorldCamera(WORLD, start, true);
      camera.resize(1280, 720);
      return camera;
    };

    test('zooming out past the last level shows it, and zooming in leads back', () => {
      const camera = round();
      camera.step(-1, 900, 100);
      expect(camera.isAfar).toBe(false);
      const before = camera.view;
      camera.step(-1, 900, 100);
      expect(camera.isAfar).toBe(true);
      camera.step(-1, 900, 100);
      camera.pan(500, 500);
      camera.step(1, 10, 10);
      expect(camera.isAfar).toBe(false);
      expect(camera.view).toEqual(before);
    });

    test('looking at another world stays as far away', () => {
      const camera = round();
      camera.step(-1, 0, 0);
      camera.step(-1, 0, 0);
      camera.show({ x: 8000, y: 8000, zoom: 1 });
      expect(camera.isAfar).toBe(true);
      camera.step(1, 0, 0);
      expect(camera.view).toEqual({ x: 8000, y: 8000, zoom: 1 });
    });
  });
});
