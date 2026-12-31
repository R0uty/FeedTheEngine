import { describe, expect, it } from 'vitest';
import { FRAYED, partsOf, type Even, type Part } from '../../src/game/render/ballScreen';
import {
  altitudeAt,
  altitudeOfWhole,
  canvasSize,
  toScreen,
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
  it.each([true, false])(
    'leaves out no pixel, and draws none twice, with even squares: %s',
    (hasEven) => {
      for (const view of views) {
        const { width, height } = canvasSize(view);
        const parts = partsOf(view, hasEven);
        // Between the corners of a square, its rows bend: only a close look finds what is missing.
        const step = view.width < 500 ? 1 : 23;
        const countAt = (part: Part, x: number, y: number) =>
          parts[part].filter((r) => x > r.left && x < r.right && y > r.top && y < r.bottom).length;
        for (let y = 0.5; y < height; y += step)
          for (let x = 0.5; x < width; x += step) {
            for (const part of neededAt(view, x, y)) {
              // The program for the frayed rows draws the rest of the cap as well.
              const other = part === 'cap' ? 'fray' : part === 'belt' ? 'even' : null;
              const count = countAt(part, x, y) + (other ? countAt(other, x, y) : 0);
              if (count !== 1)
                throw new Error(`${count} x ${part} at ${x}, ${y} of ${JSON.stringify(view)}`);
            }
          }
      }
    },
    20_000,
  );

  it('knows the ground of even squares to a fraction of a pixel, away from the frayed rows', () => {
    const placeIn = ({ sum, ...square }: Even, u: number, v: number) => {
      const [x, y] = [0, 1].map((axis) =>
        [1, u, v, u * u, v * v, u * v].reduce(
          (total, factor, i) => total + factor * (sum[i * 2 + axis] ?? NaN),
          0,
        ),
      ) as [number, number];
      const { left, top, right, bottom } = square;
      return {
        world: { x, y },
        pixel: {
          x: left + ((u + 1) / 2) * (right - left),
          y: top + ((v + 1) / 2) * (bottom - top),
        },
      };
    };
    let count = 0;
    let [farthest, north, south] = [0, Infinity, -Infinity];
    for (const at of views) {
      // The sums count from the corner of the tile that is looked at.
      const view = { ...at, x: 100.6 * TILE_SIZE, y: at.y + 0.3 * TILE_SIZE };
      const from = { x: 100 * TILE_SIZE, y: Math.floor(view.y / TILE_SIZE) * TILE_SIZE };
      for (const square of partsOf(view, true).even) {
        count += 1;
        for (const u of [-1, -0.4, 0, 0.7, 1])
          for (const v of [-1, -0.6, 0, 0.5, 1]) {
            const { world, pixel } = placeIn(square, u, v);
            const [x, y] = [world.x + from.x, world.y + from.y];
            [north, south] = [Math.min(north, y), Math.max(south, y)];
            const screen = toScreen(view, x, y);
            if (!screen) throw new Error('Behind the horizon');
            const off = Math.hypot(
              screen.x * view.ratio - pixel.x,
              screen.y * view.ratio - pixel.y,
            );
            farthest = Math.max(farthest, off);
          }
      }
    }
    expect(count).toBeGreaterThan(1000);
    expect(farthest).toBeLessThan(0.25);
    expect(north).toBeGreaterThan(FRAYED * TILE_SIZE);
    expect(south).toBeLessThan((124 - FRAYED) * TILE_SIZE);
  });

  it('finds most of the ground even close by', () => {
    const screen = { width: 1920, height: 1080, ratio: 1 };
    for (const [zoom, tilt] of [
      [1, 0],
      [2, 0.61],
    ] as const) {
      const altitude = altitudeAt(zoom, 1080);
      const { even } = partsOf({ kind: 'ball', x: 0, y: 62 * 64, altitude, tilt, ...screen }, true);
      const area = even.reduce((sum, r) => sum + (r.right - r.left) * (r.bottom - r.top), 0);
      expect(area / (1920 * 1080)).toBeGreaterThan(0.98);
    }
  });

  it('draws the ground only where it can be', () => {
    const hasEven = false;
    const areaOf = (view: BallView, part: Part) => {
      const { width, height } = canvasSize(view);
      const areas = partsOf(view, hasEven)[part].map(
        ({ left, top, right, bottom }) => (right - left) * (bottom - top),
      );
      return areas.reduce((a, b) => a + b, 0) / (width * height);
    };
    const screen = { width: 1920, height: 1080, ratio: 1 };
    const base = { kind: 'ball', x: 0, y: 62 * TILE_SIZE, tilt: 0, ...screen } as const;
    const near = { ...base, altitude: altitudeAt(1, 1080) };
    expect(
      ['even', 'belt', 'cap', 'fray', 'sky'].map((part) => areaOf(near, part as Part)),
    ).toEqual([0, 1, 0, 0, 0]);
    // The disc itself covers a third of the screen.
    expect(areaOf({ ...base, altitude: altitudeOfWhole(screen, 0.86) }, 'belt')).toBeLessThan(0.42);
  });
});
