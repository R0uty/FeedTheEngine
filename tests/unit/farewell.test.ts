import { describe, expect, test } from 'vitest';
import {
  breakingAt,
  BREAKS,
  CALM_FAREWELL_MS,
  Farewell,
  FAREWELL_MS,
  farewellAt,
  lurchAt,
} from '../../src/game/farewell';

const STEP = 10;
const all = (calm: boolean) =>
  Array.from({ length: (calm ? CALM_FAREWELL_MS : FAREWELL_MS) / STEP + 1 }, (_, i) =>
    farewellAt(i * STEP, calm),
  );

describe.each([false, true])('the farewell, calm: %s', (calm) => {
  const moments = all(calm);

  test('begins with nothing, and ends with the planet gone', () => {
    expect(moments[0]).toEqual({ ms: 0, zoom: 0, crack: 0, flash: 0, shake: 0 });
    const end = {
      ms: calm ? CALM_FAREWELL_MS : FAREWELL_MS,
      zoom: 1,
      crack: 1,
      flash: 0,
      shake: 0,
    };
    expect(moments.at(-1)).toEqual(end);
    // However late the next page is.
    expect(farewellAt(1e9, calm)).toEqual(end);
  });

  test('draws back before anything cracks, and never goes back', () => {
    for (const [i, { zoom, crack, flash, shake }] of moments.entries()) {
      for (const value of [zoom, crack, flash, shake]) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      }
      if (crack > 0) expect(zoom).toBe(1);
      expect(zoom).toBeGreaterThanOrEqual(moments[i - 1]?.zoom ?? 0);
      expect(crack).toBeGreaterThanOrEqual(moments[i - 1]?.crack ?? 0);
    }
  });
});

test('there is a single flash, when the planet breaks', () => {
  const moments = all(false);
  const isRising = (i: number) => (moments[i]?.flash ?? 0) > (moments[i - 1]?.flash ?? 0);
  const rises = moments.filter((_, i) => isRising(i) && !isRising(i - 1));
  expect(rises).toHaveLength(1);
  expect(rises[0]?.crack).toBeCloseTo(BREAKS, 1);
  expect(Math.max(...moments.map(({ flash }) => flash))).toBe(1);
});

test('the cracks are all open before anything falls apart', () => {
  const moments = all(false).map(breakingAt);
  expect(moments[0]).toEqual({ opening: 0, falling: 0 });
  expect(moments.at(-1)).toEqual({ opening: 1, falling: 1 });
  for (const { opening, falling } of moments) if (falling > 0) expect(opening).toBe(1);
});

test('the planet lurches slowly', () => {
  // In a sixth of a second, no more than an eighth of the way from one side to the other and back.
  for (let ms = 0; ms < FAREWELL_MS; ms += 50) {
    const [now, soon] = [lurchAt(ms, 1), lurchAt(ms + 160, 1)];
    expect(Math.hypot(soon.x - now.x, soon.y - now.y)).toBeLessThan(8);
  }
  expect(Math.hypot(...Object.values(lurchAt(1234, 0)))).toBe(0);
});

test('with calmer effects nothing flashes or shakes', () => {
  for (const { flash, shake } of all(true)) expect([flash, shake]).toEqual([0, 0]);
});

describe('time', () => {
  const play = (farewell: Farewell, from: number, to: number) => {
    for (let now = from; now <= to; now += 100) farewell.frame(now);
  };

  test('runs with the frames, whenever it begins', () => {
    const farewell = new Farewell(true);
    play(farewell, 70_000, 72_000);
    expect(farewell.now).toEqual(farewellAt(2000, true));
    expect(farewell.isOver).toBe(false);
    play(farewell, 72_100, 74_000);
    expect(farewell.isOver).toBe(true);
  });

  test('what happens in a hidden tab does not count, and it still ends', () => {
    const farewell = new Farewell(false);
    play(farewell, 0, 3000);
    farewell.hold();
    play(farewell, 600_000, 605_900);
    expect(farewell.isOver).toBe(false);
    play(farewell, 606_000, 606_000);
    expect(farewell.isOver).toBe(true);
  });
});
