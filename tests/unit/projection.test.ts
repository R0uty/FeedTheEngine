import { describe, expect, it } from 'vitest';
import { WorldCamera, ZOOM_LEVELS } from '../../src/game/camera';
import {
  altitudeAt,
  altitudeOfWhole,
  axesAt,
  BELT,
  canvasSize,
  rowToLookAt,
  seenOnBall,
  toScreen,
  underPoint,
  zoomFrom,
  type BallView,
  type FlatView,
} from '../../src/game/render/projection';
import { TILE_SIZE } from '../../src/shared/grid';
import { gridOf } from '../../src/world/grid';

describe('projection', () => {
  it.each(ZOOM_LEVELS)('agrees with the camera at zoom %s, there and back', (zoom) => {
    const camera = new WorldCamera(64 * 200);
    camera.resize(1281, 719);
    camera.show({ x: 4321.5, y: 6007.25, zoom });
    const { x: left, y: top } = camera.toWorld(0, 0);
    const projection: FlatView = {
      kind: 'flat',
      left,
      top,
      zoom,
      width: 1281,
      height: 719,
      ratio: 1.5,
    };
    for (const [screenX, screenY] of [
      [0, 0],
      [1281, 719],
      [17, 503],
    ] as const) {
      const world = camera.toWorld(screenX, screenY);
      const screen = toScreen(projection, world.x, world.y);
      expect(screen.x).toBeCloseTo(screenX, 8);
      expect(screen.y).toBeCloseTo(screenY, 8);
      expect(underPoint(projection, screenX, screenY).x).toBeCloseTo(world.x, 8);
      expect(underPoint(projection, screenX, screenY).y).toBeCloseTo(world.y, 8);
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

describe('projection on a ball', () => {
  const [WIDTH, HEIGHT] = [1920, 1080];
  const [CLOSE, WHOLE] = [altitudeAt(2, HEIGHT), altitudeOfWhole({ width: WIDTH, height: HEIGHT })];
  const TILTED = (35 * Math.PI) / 180;

  it('knows which ways are east, north and up at a place', () => {
    const tile = TILE_SIZE;
    for (const tilt of [0, TILTED])
      for (const [x, y] of [
        [2, 5],
        [383, 62],
        [20, 119],
      ] as const) {
        const view: BallView = {
          ...{ kind: 'ball', x: 0, y: 40 * tile, altitude: WHOLE, tilt },
          ...{ width: WIDTH, height: HEIGHT, ratio: 1 },
        };
        const axes = axesAt(view, x * tile, y * tile);
        for (const [i, a] of axes.entries())
          for (const [j, b] of axes.entries())
            expect(a.reduce((sum, part, k) => sum + part * (b[k] ?? 0), 0)).toBeCloseTo(+(i === j));
        const [east, north, up] = axes;
        const near = (dx: number, dy: number) => axesAt(view, x * tile + dx, y * tile + dy)[2];
        for (const [axis, there] of [
          [east, near(1, 0)],
          [north, near(0, -1)],
        ] as const) {
          const way = there.map((part, i) => part - (up[i] ?? 0));
          const length = Math.hypot(...way);
          way.forEach((part, i) => expect(part / length).toBeCloseTo(axis[i] ?? 0, 3));
        }
      }
  });
  const grid = gridOf('belt');
  const look = (column: number, row: number, altitude: number, tilt = 0): BallView => ({
    kind: 'ball',
    x: column * TILE_SIZE,
    y: row * TILE_SIZE,
    altitude,
    tilt,
    width: WIDTH,
    height: HEIGHT,
    ratio: 1,
  });
  const views = [CLOSE, altitudeAt(0.5, HEIGHT), WHOLE].flatMap((altitude) =>
    [0, TILTED].flatMap((tilt) =>
      // In the middle, on the meeting line on both sides, and at both edges.
      [look(200, 62, altitude, tilt), look(0.1, 40, altitude, tilt)].concat(
        [look(383.9, 90, altitude, tilt), look(10, 0, altitude, tilt)],
        [look(300, grid.height, altitude, tilt)],
      ),
    ),
  );

  it('knows the size of the belt', () => {
    expect(BELT).toEqual({ around: grid.width, across: grid.height });
  });

  it('agrees there and back, everywhere on the screen', () => {
    let hits = 0;
    for (const view of views)
      for (let x = 0; x <= WIDTH; x += 96)
        for (let y = 0; y <= HEIGHT; y += 90) {
          const world = underPoint(view, x, y);
          if (!world) continue;
          hits += 1;
          // By its own name, where `underPoint` may give one beyond the last column.
          const column = grid.column(world.x, TILE_SIZE);
          const screen = toScreen(view, column, world.y);
          expect(screen).not.toBeNull();
          const again = underPoint(view, screen?.x ?? NaN, screen?.y ?? NaN);
          const off = grid.across(column, again?.x ?? NaN, TILE_SIZE);
          expect(Math.abs(off) / TILE_SIZE).toBeLessThan(0.01);
          expect(Math.abs((again?.y ?? NaN) - world.y) / TILE_SIZE).toBeLessThan(0.01);
          // Where a pixel covers many tiles at the edge of the ball, this one is the stricter.
          expect(screen?.x).toBeCloseTo(x, 3);
          expect(screen?.y).toBeCloseTo(y, 3);
        }
    expect(hits).toBeGreaterThan(5000);
  });

  it('shows what the camera looks at in the middle, in its size, and north above it', () => {
    for (const view of views) {
      const middle = toScreen(view, view.x, view.y);
      expect(middle?.x).toBeCloseTo(WIDTH / 2, 6);
      expect(middle?.y).toBeCloseTo(HEIGHT / 2, 6);
      expect(toScreen(view, view.x, view.y - 9)?.y).toBeLessThan(HEIGHT / 2);
      expect(toScreen(view, view.x + 9, view.y)?.x).toBeGreaterThan(WIDTH / 2);
    }
    for (const zoom of [0.25, 1, 2]) {
      const view = look(200, 62, altitudeAt(zoom, HEIGHT));
      expect(zoomFrom(view)).toBeCloseTo(zoom, 10);
      const shift = (toScreen(view, view.x + 1, view.y)?.x ?? NaN) - WIDTH / 2;
      expect(shift).toBeCloseTo(zoom, 4);
    }
  });

  it('keeps tiles square', () => {
    for (const row of [0, 30, 62, 124]) {
      const view = look(200, row, CLOSE);
      const across = (toScreen(view, view.x + 1, view.y)?.x ?? NaN) - WIDTH / 2;
      const down = (toScreen(view, view.x, view.y + 1)?.y ?? NaN) - HEIGHT / 2;
      expect(across / down).toBeCloseTo(1, 3);
    }
  });

  it('finds nothing beside the ball and shows nothing behind the horizon', () => {
    const view = look(5, 62, WHOLE);
    expect(underPoint(view, 5, 5)).toBeNull();
    expect(underPoint(view, WIDTH - 5, HEIGHT / 2)).toBeNull();
    // Half a turn away, by either name.
    expect(toScreen(view, 197 * TILE_SIZE, view.y)).toBeNull();
    expect(toScreen(view, -187 * TILE_SIZE, view.y)).toBeNull();
    // Just across the meeting line.
    expect(toScreen(view, 383 * TILE_SIZE, view.y)?.x).toBeLessThan(WIDTH / 2);
    // The horizon in the north, when tilted.
    const tilted = look(5, 62, CLOSE * 4, TILTED);
    expect(underPoint(tilted, WIDTH / 2, 0)).toBeNull();
    expect(underPoint(tilted, WIDTH / 2, HEIGHT)).not.toBeNull();
  });

  it('fills the shorter side of the screen from the altitude of the whole ball', () => {
    for (const [width, height] of [
      [1920, 1080],
      [600, 900],
    ] as const) {
      const view = { ...look(50, 62, altitudeOfWhole({ width, height })), width, height };
      const side = Math.min(width, height) / 2;
      const [x, y] = [width / 2, height / 2];
      expect(underPoint(view, x + side * 0.999, y)).not.toBeNull();
      expect(underPoint(view, x + side * 1.001, y)).toBeNull();
      expect(underPoint(view, x, y - side * 0.999)).not.toBeNull();
      expect(underPoint(view, x, y - side * 1.001)).toBeNull();
    }
  });

  it('says which row to look at, so that another one lies under a point', () => {
    for (const view of views) {
      const at = { x: WIDTH * 0.45, y: HEIGHT * 0.6 };
      const row = 70 * TILE_SIZE;
      const y = rowToLookAt(view, row, at);
      expect(underPoint({ ...view, y: y ?? NaN }, at.x, at.y)?.y).toBeCloseTo(row, 5);
    }
    expect(rowToLookAt(look(5, 62, WHOLE), 0, { x: 0, y: 0 })).toBeNull();
  });

  it('never leaves out what can be seen, but most of what cannot', () => {
    for (const altitude of [CLOSE, 0.5, WHOLE])
      for (const tilt of [0, TILTED])
        for (const [column, row] of [
          [383.9, 62],
          [0.1, 2],
          [200, 121],
        ] as const) {
          const view: BallView = {
            kind: 'ball',
            x: column * TILE_SIZE,
            y: row * TILE_SIZE,
            altitude,
            tilt,
            width: WIDTH,
            height: HEIGHT,
            ratio: 1,
          };
          const isSeen = seenOnBall(view);
          let [hidden, kept] = [0, 0];
          for (let y = 0; y <= BELT.across; y += 3.7)
            for (let x = 0; x < BELT.around; x += 3.3) {
              const at = [x * TILE_SIZE, y * TILE_SIZE] as const;
              const screen = toScreen(view, ...at);
              const isIn =
                screen !== null &&
                screen.x >= 0 &&
                screen.x <= WIDTH &&
                screen.y >= 0 &&
                screen.y <= HEIGHT;
              if (isIn) {
                expect(isSeen(...at, 0.01)).toBe(true);
                // Seen from some way off, it counts once it reaches that far.
                expect(isSeen(at[0] + 300, at[1], 420)).toBe(true);
              } else {
                hidden += 1;
                if (isSeen(...at, 0.01)) kept += 1;
              }
            }
          expect(kept).toBeLessThan(hidden * 0.02);
        }
  });
});
