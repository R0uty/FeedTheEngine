import { describe, expect, it } from 'vitest';
import { BallCamera } from '../../src/game/ballCamera';
import {
  altitudeAt,
  toScreen,
  underPoint,
  zoomFrom,
  type Point,
} from '../../src/game/render/projection';
import { TILE_SIZE } from '../../src/shared/grid';
import { gridOf } from '../../src/world/grid';

const [WIDTH, HEIGHT] = [1280, 720];
const MIDDLE = { x: WIDTH / 2, y: HEIGHT / 2 };
const SOUTH = 124 * TILE_SIZE;
const FRAME = 16;
const grid = gridOf('belt');

/** At a zoom, or with the whole planet in view if there is none. */
function setup(zoom?: number, column = 100, row = 62) {
  const camera = new BallCamera({ x: column * TILE_SIZE, y: row * TILE_SIZE });
  camera.resize(WIDTH, HEIGHT);
  if (zoom) camera.goTo(column * TILE_SIZE, row * TILE_SIZE, altitudeAt(zoom, HEIGHT));
  return camera;
}

function expectUnder(camera: BallCamera, at: Point, ground: Point | null): void {
  const now = underPoint(camera.view, at.x, at.y);
  if (!now || !ground) throw new Error('No ground there');
  expect(Math.abs(grid.across(now.x, ground.x, TILE_SIZE))).toBeLessThan(0.01);
  expect(Math.abs(now.y - ground.y)).toBeLessThan(0.01);
}

/** Drags to the west for ten frames and lets go. Returns how fast it was, in world pixels. */
function fling(camera: BallCamera): number {
  let from = { x: 700, y: 360 };
  let last = 0;
  for (let i = 0; i < 10; i++) {
    const to = { x: from.x - 12, y: from.y };
    const { x } = camera.view;
    camera.spin(from, to);
    camera.update(FRAME);
    last = grid.across(x, camera.view.x, TILE_SIZE);
    from = to;
  }
  return last;
}

describe('BallCamera', () => {
  it('starts with the whole planet in view', () => {
    const camera = setup();
    expect(camera.isAfar).toBe(true);
    for (const y of [20, HEIGHT - 20]) expect(underPoint(camera.view, MIDDLE.x, y)).toBeNull();
  });

  it.each([2, 1, 0.3, undefined])('keeps the ground under the pointer in a drag at %s', (zoom) => {
    // Beside the meeting line, which the drag crosses.
    for (const tilt of [0, 1]) {
      const camera = setup(zoom, 383.5, 50);
      camera.tiltBy(tilt);
      let from = { x: 600, y: 330 };
      const ground = underPoint(camera.view, from.x, from.y);
      for (const [dx, dy] of [
        [40, 3],
        [-90, 25],
        [70, -30],
        [31, 17],
      ] as const) {
        const to = { x: from.x + dx, y: from.y + dy };
        camera.spin(from, to);
        expectUnder(camera, to, ground);
        from = to;
      }
      expect(camera.view.x).toBeGreaterThanOrEqual(0);
      expect(camera.view.x).toBeLessThan(384 * TILE_SIZE);
    }
  });

  it('turns also when the drag is beside the planet or on a cap, without a jump', () => {
    const camera = setup();
    const start = camera.view;
    camera.spin({ x: 20, y: 360 }, { x: 10, y: 360 });
    const moved = grid.across(start.x, camera.view.x, TILE_SIZE);
    expect(moved * zoomFrom(start)).toBeCloseTo(10, 6);
    // Close to the pole, a pixel would be many degrees.
    camera.goTo(100 * TILE_SIZE, 0);
    const pole = toScreen(camera.view, camera.view.x, -Infinity);
    if (!pole) throw new Error('The pole is not in view');
    const { x } = camera.view;
    camera.spin({ x: pole.x + 3, y: pole.y }, { x: pole.x - 3, y: pole.y });
    expect(Math.abs(grid.across(x, camera.view.x, TILE_SIZE))).toBeLessThan(2 * TILE_SIZE);
  });

  it('goes on spinning from afar and runs out by itself', () => {
    const camera = setup();
    const speed = fling(camera);
    expect(speed).toBeGreaterThan(0);
    let last = speed * 1.01;
    let frames = 0;
    for (; frames < 1000; frames++) {
      const { x } = camera.view;
      camera.update(FRAME);
      const step = grid.across(x, camera.view.x, TILE_SIZE);
      if (step === 0) break;
      expect(step).toBeGreaterThan(0);
      expect(step).toBeLessThan(last);
      last = step;
    }
    expect(frames * FRAME).toBeGreaterThan(1000);
    expect(frames * FRAME).toBeLessThan(6000);
  });

  it('does not spin after the pointer has rested', () => {
    const camera = setup();
    fling(camera);
    const at = { x: 580, y: 360 };
    for (let i = 0; i < 40; i++) {
      camera.spin(at, at);
      camera.update(FRAME);
    }
    const { x } = camera.view;
    for (let i = 0; i < 100; i++) camera.update(FRAME);
    expect(Math.abs(grid.across(x, camera.view.x, TILE_SIZE))).toBeLessThan(1);
  });

  it('does not spin by itself close to the ground', () => {
    const camera = setup(1);
    fling(camera);
    const { view } = camera;
    camera.update(FRAME);
    expect(camera.view).toEqual(view);
  });

  it('can be stopped, also while the last drag is not counted yet', () => {
    const camera = setup();
    fling(camera);
    camera.spin({ x: 600, y: 360 }, { x: 560, y: 360 });
    expect(camera.stop()).toBe(true);
    expect(camera.stop()).toBe(false);
    const { view } = camera;
    camera.update(FRAME);
    camera.update(FRAME);
    expect(camera.view).toEqual(view);
  });

  it('stops a spin at once with calmer effects, which leave the tilt alone', () => {
    const camera = setup();
    fling(camera);
    camera.update(FRAME);
    camera.isCalm = true;
    const { view } = camera;
    camera.update(FRAME);
    camera.update(FRAME);
    expect(camera.view).toEqual(view);
    const close = setup(1);
    close.isCalm = true;
    close.tiltBy(0.3);
    expect(close.view.tilt).toBeCloseTo(0.3);
  });

  it('zooms without steps from 2x to the whole planet, and keeps the ground under the pointer', () => {
    const camera = setup();
    const at = { x: 700, y: 300 };
    const ground = underPoint(camera.view, at.x, at.y);
    let last = zoomFrom(camera.view);
    for (let i = 0; i < 200 && last < 2 - 1e-9; i++) {
      camera.zoomBy(1.05, at.x, at.y);
      const zoom = zoomFrom(camera.view);
      expect(zoom / last).toBeLessThan(1.0501);
      expect(zoom).toBeGreaterThan(last);
      expectUnder(camera, at, ground);
      last = zoom;
    }
    expect(last).toBeCloseTo(2, 9);
    camera.zoomBy(3, at.x, at.y);
    expect(zoomFrom(camera.view)).toBeCloseTo(2, 9);
    camera.zoomBy(1e-6, at.x, at.y);
    expect(camera.view.altitude).toBe(setup().view.altitude);
  });

  it('zooms towards the middle when the pointer is beside the planet', () => {
    const camera = setup();
    const { x, y } = camera.view;
    camera.zoomBy(1.2, 3, 3);
    expect(camera.view).toMatchObject({ x, y });
  });

  it.each([2, 0.5, undefined])('looks at nothing beyond the belt at %s', (zoom) => {
    const camera = setup(zoom);
    camera.pan(0, -1e6);
    expect(camera.view.y).toBe(0);
    camera.pan(0, 1e6);
    expect(camera.view.y).toBe(SOUTH);
    // In steps that do not end at the edge by chance.
    camera.goTo(0, SOUTH - 0.7 * TILE_SIZE);
    for (let i = 0; i < 30; i++) {
      camera.spin({ x: 640, y: 350 }, { x: 640, y: 239 });
      expect(camera.view.y).toBeLessThanOrEqual(SOUTH);
    }
    expect(camera.view.y).toBe(SOUTH);
    camera.goTo(0, -500);
    expect(camera.view.y).toBe(0);
    camera.zoomBy(1.5, 640, 100);
    expect(camera.view.y).toBe(0);
  });

  it('moves by pixels of the screen, all the way around', () => {
    const camera = setup(1, 383.97, 20);
    camera.tiltBy(0.5);
    const ground = underPoint(camera.view, MIDDLE.x + 5, MIDDLE.y - 4);
    camera.pan(5, -4);
    const now = underPoint(camera.view, MIDDLE.x, MIDDLE.y);
    expect(Math.abs(grid.across(now?.x ?? NaN, ground?.x ?? NaN, TILE_SIZE))).toBeLessThan(0.2);
    expect(Math.abs((now?.y ?? NaN) - (ground?.y ?? NaN))).toBeLessThan(0.2);
    expect(camera.view.x).toBeLessThan(10);
  });

  it('tilts up to 35 degrees, but not from afar', () => {
    const camera = setup(1);
    camera.tiltBy(-1);
    expect(camera.view.tilt).toBe(0);
    camera.tiltBy(5);
    expect(camera.view.tilt).toBeCloseTo((35 * Math.PI) / 180);
    camera.zoomBy(1e-6, MIDDLE.x, MIDDLE.y);
    expect(camera.view.tilt).toBe(0);
    camera.goTo(0, 0, altitudeAt(1, HEIGHT));
    expect(camera.view.tilt).toBeCloseTo((35 * Math.PI) / 180);
  });

  it('is afar once tiles are smaller than 8 pixels, or the whole planet is in view', () => {
    // In a low window tiles become small first.
    const low = new BallCamera();
    low.resize(1000, 500);
    low.goTo(0, 0, altitudeAt(0.126, 500));
    expect(low.isAfar).toBe(false);
    low.goTo(0, 0, altitudeAt(0.124, 500));
    expect(low.isAfar).toBe(true);
    expect(underPoint(low.view, 500, 1)).not.toBeNull();
    // In a high one, the planet is in view before.
    const high = new BallCamera({ x: 0, y: SOUTH / 2 });
    high.resize(2560, 1440);
    expect(zoomFrom(high.view) * TILE_SIZE).toBeGreaterThan(8);
    expect(high.isAfar).toBe(true);
    while (underPoint(high.view, 1280, 1) === null) {
      expect(high.isAfar).toBe(true);
      high.zoomBy(1.005, 1280, 720);
    }
    high.zoomBy(1.01, 1280, 720);
    expect(high.isAfar).toBe(false);
  });

  it('keeps the size of things in another window, and the whole planet in view', () => {
    const camera = setup(1);
    camera.resize(1000, 1000);
    expect(zoomFrom(camera.view)).toBeCloseTo(1, 9);
    const far = setup();
    far.resize(500, 900);
    expect(underPoint(far.view, 3, 450)).toBeNull();
    expect(far.isAfar).toBe(true);
  });

  it('begins where it is told to, in the size it is told to', () => {
    const camera = new BallCamera({ x: -2 * TILE_SIZE, y: 40 * TILE_SIZE, zoom: 0.5 });
    camera.resize(WIDTH, HEIGHT);
    expect(camera.view).toMatchObject({ x: 382 * TILE_SIZE, y: 40 * TILE_SIZE });
    expect(zoomFrom(camera.view)).toBeCloseTo(0.5, 9);
  });

  it('says how large a tile is in the middle, also far from the equator', () => {
    for (const row of [62, 5]) {
      const camera = setup(0.7, 383, row);
      const [x, y] = [383 * TILE_SIZE, row * TILE_SIZE];
      const [a, b] = [0, TILE_SIZE].map((east) => toScreen(camera.view, x + east, y));
      expect(((b?.x ?? NaN) - (a?.x ?? NaN)) / TILE_SIZE / camera.zoom).toBeCloseTo(1, 3);
    }
  });

  it('comes closer with the wheel, by as much as it turns', () => {
    const camera = setup(0.5);
    const { altitude } = camera.view;
    camera.scroll(-100, 100, 100);
    const near = camera.view.altitude;
    expect(altitude / near).toBeGreaterThan(1.1);
    expect(altitude / near).toBeLessThan(1.3);
    // A trackpad sends many small turns.
    for (let i = 0; i < 25; i++) camera.scroll(4, 100, 100);
    expect(camera.view.altitude).toBeCloseTo(altitude, 9);
  });

  it('finds the ground under the pointer, and none beside the planet', () => {
    const camera = setup();
    expect(camera.toWorld(3, 3)).toBeNull();
    const middle = camera.toWorld(MIDDLE.x, MIDDLE.y);
    expect(middle?.x).toBeCloseTo(100 * TILE_SIZE, 6);
    expect(middle?.y).toBeCloseTo(62 * TILE_SIZE, 6);
  });
});

describe('drawing back at the end of a planet', () => {
  const place = (x: number, y: number) => ({ x: x * TILE_SIZE, y: y * TILE_SIZE });
  /** Goes all the way in so many frames, and gives the views, the first one from before it began. */
  function drawBack(camera: BallCamera, to: Point, frames = 100) {
    const views = [camera.view];
    for (let i = 0; i <= frames; i++) {
      camera.drawBack(to, i / frames, FRAME);
      views.push(camera.view);
    }
    return views;
  }

  it.each([
    [100, 62],
    [200, 27],
    [200, 96],
    [0, 4],
    [383, 120],
  ])('ends with the whole planet, and %s, %s on it, wherever it began', (x, y) => {
    const to = place(x, y);
    const ends = [undefined, 0.3, 2].flatMap((zoom) =>
      [10, 190, 290].map((column) => {
        const camera = setup(zoom, column, 100);
        camera.tiltBy(1);
        const end = drawBack(camera, to).at(-1);
        expect(camera.isAfar).toBe(true);
        return end;
      }),
    );
    // Nothing is left of where it was.
    for (const end of ends) expect({ ...end, x: 0 }).toEqual({ ...ends[0], x: 0 });
    const [end] = ends;
    if (!end) throw new Error('No view');
    expect(end.tilt).toBe(0);
    const at = toScreen(end, to.x, to.y);
    if (!at) throw new Error('Not in view');
    expect(Math.hypot(at.x - MIDDLE.x, at.y - MIDDLE.y)).toBeLessThan(0.3 * HEIGHT);
  });

  it('begins where it was, and goes the shorter way round without a jump', () => {
    for (const zoom of [undefined, 0.5, 2])
      for (const [from, to] of [
        [370, 10],
        [10, 330],
        [100, 260],
      ] as const) {
        const views = drawBack(setup(zoom, from, 90), place(to, 40));
        expect(views[1]).toEqual(views[0]);
        const steps = views.slice(1).map((view, i) => {
          const before = views[i] ?? view;
          const dx = grid.across(before.x, view.x, TILE_SIZE);
          // As far as it moves on the screen.
          expect(Math.abs(dx) * zoomFrom(view)).toBeLessThan(WIDTH / 8);
          expect(view.altitude).toBeGreaterThanOrEqual(before.altitude);
          return dx;
        });
        // A little beyond the place, which then lies beside the middle.
        const goal = grid.across(from * TILE_SIZE, (to + 20) * TILE_SIZE, TILE_SIZE);
        expect(steps.reduce((sum, step) => sum + step, 0)).toBeCloseTo(goal, 3);
        expect(steps.every((step) => step * Math.sign(goal) >= -1e-6)).toBe(true);
      }
  });

  it('lets a spin run out on the way, and ends at the same place', () => {
    const camera = setup();
    const speed = fling(camera);
    const views = drawBack(camera, place(30, 62));
    const first = grid.across(views[0]?.x ?? 0, views[1]?.x ?? 0, TILE_SIZE);
    expect(first / speed).toBeGreaterThan(0.6);
    expect(first / speed).toBeLessThan(1.1);
    expect(camera.view.x).toBeCloseTo(50 * TILE_SIZE, 3);

    const calm = setup();
    fling(calm);
    calm.isCalm = true;
    const { x } = calm.view;
    calm.drawBack(place(30, 62), 0, FRAME);
    expect(calm.view.x).toBe(x);
  });

  it('takes no orders meanwhile, but follows the size of the window', () => {
    const [camera, other] = [setup(1), setup(1)];
    for (const [i, one] of [camera, other].entries()) {
      one.drawBack(place(30, 62), 0.4, FRAME);
      if (i === 0) {
        one.pan(300, 40);
        one.scroll(-400, 200, 200);
      }
      one.drawBack(place(30, 62), 0.5, FRAME);
    }
    expect(camera.view).toEqual(other.view);
    camera.drawBack(place(30, 62), 1, FRAME);
    camera.resize(800, 900);
    camera.drawBack(place(30, 62), 1, FRAME);
    const small = new BallCamera();
    small.resize(800, 900);
    expect(camera.view.altitude).toBe(small.view.altitude);
  });
});
