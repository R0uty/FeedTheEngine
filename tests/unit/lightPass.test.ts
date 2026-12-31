import { expect, test } from 'vitest';
import { coarse } from '../../src/game/render/lightPass';
import { altitudeAt, canvasSize, toScreen, type BallView } from '../../src/game/render/projection';

test.each([
  { width: 1920, height: 1080, ratio: 1, size: { width: 242, height: 137 } },
  { width: 1281, height: 719, ratio: 1.5, size: { width: 163, height: 92 } },
])('the light at $width x $height, ratio $ratio', ({ width, height, ratio, size }) => {
  const view = { kind: 'flat' as const, left: 100.3, top: -40.7, zoom: 0.5, width, height, ratio };
  const light = coarse(view);
  // One pixel for eight of the screen, whatever the ratio, and one more on each side.
  expect(canvasSize(light)).toEqual(size);
  for (const [x, y] of [
    [100.3, -40.7],
    [812, 333],
  ] as const) {
    const onScreen = toScreen(view, x, y);
    const inLight = toScreen(light, x, y);
    expect(inLight.x).toBeCloseTo(onScreen.x / 8 + 1);
    expect(inLight.y).toBeCloseTo(onScreen.y / 8 + 1);
  }
});

test('the light of a ball shows the same view with an eighth of the pixels', () => {
  const view: BallView = {
    kind: 'ball',
    x: 24_500,
    y: 3000,
    altitude: altitudeAt(0.5, 1080),
    tilt: 0.4,
    width: 1920,
    height: 1080,
    ratio: 1.5,
  };
  const light = coarse(view);
  expect(canvasSize(light)).toEqual({ width: 240, height: 135 });
  // Counted in CSS pixels, as on the canvas.
  expect(toScreen(light, 40, 3100)).toEqual(toScreen(view, 40, 3100));
});
