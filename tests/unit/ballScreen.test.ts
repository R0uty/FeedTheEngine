import { describe, expect, it } from 'vitest';
import { FRAYED, partsOf, type Part } from '../../src/game/render/ballScreen';
import {
  altitudeAt,
  altitudeOfWhole,
  canvasSize,
  underPoint,
  type BallView,
} from '../../src/game/render/projection';
import { TILE_SIZE } from '../../src/shared/grid';

const views = [
  { width: 1920, height: 1080, ratio: 1 },
  { width: 1024, height: 640, ratio: 1.25 },
  { width: 300, height: 340, ratio: 1 },
].flatMap((screen) =>
  [2, 0.8, 0.4, 0.2, 0].flatMap((zoom) =>
    [0, 0.3, 0.61].flatMap((tilt) =>
      [0, 9, 62, 121].map((row): BallView => {
        const altitude = zoom ? altitudeAt(zoom, screen.height) : altitudeOfWhole(screen, 0.86);
        return { kind: 'ball', x: 0, y: row * TILE_SIZE, altitude, tilt, ...screen };
      }),
    ),
  ),
);

/** What a pixel of the canvas needs. `cap` where only a cap can be, and `fray` near its edge. */
function neededAt(view: BallView, x: number, y: number): Part[] {
  const at = underPoint(view, x / view.ratio, y / view.ratio);
  if (!at) return ['sky'];
  const row = at.y / TILE_SIZE;
  const inside = Math.min(row, 124 - row);
  return inside < 0 ? ['cap'] : inside < FRAYED ? ['belt', 'fray'] : ['belt'];
}

describe('partsOf', () => {
  it('leaves out no pixel that a part needs, and draws none twice', () => {
    for (const view of views) {
      const { width, height } = canvasSize(view);
      const parts = partsOf(view);
      // Between the corners of a square, its rows bend: only a close look finds what is missing.
      const step = view.width < 500 ? 1 : 23;
      const countAt = (part: Part, x: number, y: number) =>
        parts[part].filter((r) => x > r.left && x < r.right && y > r.top && y < r.bottom).length;
      for (let y = 0.5; y < height; y += step)
        for (let x = 0.5; x < width; x += step) {
          for (const part of neededAt(view, x, y)) {
            // The program for the frayed rows draws the rest of the cap as well.
            const count = countAt(part, x, y) + (part === 'cap' ? countAt('fray', x, y) : 0);
            if (count !== 1)
              throw new Error(`${count} x ${part} at ${x}, ${y} of ${JSON.stringify(view)}`);
          }
        }
    }
  });

  it('draws the ground only where it can be', () => {
    const areaOf = (view: BallView, part: Part) => {
      const { width, height } = canvasSize(view);
      const areas = partsOf(view)[part].map(
        ({ left, top, right, bottom }) => (right - left) * (bottom - top),
      );
      return areas.reduce((a, b) => a + b, 0) / (width * height);
    };
    const screen = { width: 1920, height: 1080, ratio: 1 };
    const base = { kind: 'ball', x: 0, y: 62 * TILE_SIZE, tilt: 0, ...screen } as const;
    const near = { ...base, altitude: altitudeAt(1, 1080) };
    expect(['belt', 'cap', 'fray', 'sky'].map((part) => areaOf(near, part as Part))).toEqual([
      1, 0, 0, 0,
    ]);
    // The disc itself covers a third of the screen.
    expect(areaOf({ ...base, altitude: altitudeOfWhole(screen, 0.86) }, 'belt')).toBeLessThan(0.42);
  });
});
