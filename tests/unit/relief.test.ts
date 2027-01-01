import { describe, expect, it } from 'vitest';
import { BUILDINGS } from '../../src/data/buildings';
import { Lift, nearnessOf, raisedUnder, type Rise } from '../../src/game/relief';
import { riseFor } from '../../src/game/render/raisedPass';
import {
  altitudeAt,
  altitudeOfWhole,
  toScreen,
  underPoint,
  type BallView,
} from '../../src/game/render/projection';
import { RELIEF_SCALE, SHADOW_START, shadowName } from '../../src/game/render/reliefSheet';
import type { BuildingType, Located } from '../../src/shared/building';
import { TILE_SIZE } from '../../src/shared/grid';
import { gridOf } from '../../src/world/grid';
import { RAISED } from '../../tools/art/heights';
import { darknessAt, FRAMES, RELIEF } from './relief';

const GRID = gridOf('belt');
const TYPES = Object.keys(RAISED) as BuildingType[];
/** As far as the view can be tilted. */
const view = (x: number, y: number, tilt = (35 * Math.PI) / 180): BallView => ({
  kind: 'ball',
  x: x * TILE_SIZE,
  y: y * TILE_SIZE,
  altitude: altitudeAt(1, 900),
  tilt,
  width: 1600,
  height: 900,
  ratio: 1,
});
const up: Rise = { relief: RELIEF, share: 1, shade: 1 };

/** A world with only these in it. */
function worldOf(...buildings: Located[]) {
  return (x: number, y: number) =>
    buildings.find((building) => {
      const { size } = BUILDINGS[building.type];
      const east = GRID.across(building.x, x);
      return east >= 0 && east < size && y >= building.y && y < building.y + size;
    });
}
const engineAt = (x: number, y: number): Located => ({ type: 'engine', x, y, rotation: 0 });
/** In the middle of the north-western tower of an Engine. */
const TOWER = { x: 66, y: 56 };
/** On one of its horns. */
const HORN = { x: 106, y: 35 };

describe('the heights of buildings', () => {
  it.each(TYPES)('%s has a picture of them, and a shadow', (type) => {
    const heights = RELIEF.of(type);
    const shadow = FRAMES.get(shadowName(type));
    // Low boxes over a conveyor, and all else.
    const isLow = type === 'splitter' || type === 'junction';
    expect(heights?.most).toBeGreaterThanOrEqual(isLow ? 20 : 40);
    // Higher ones would hide too much, and reach out of view.
    expect(heights?.most).toBeLessThanOrEqual(120);
    // It falls to the south-east, and empty borders would cost time.
    const room = SHADOW_START / RELIEF_SCALE;
    expect(shadow?.w).toBeGreaterThan((heights?.frame.w ?? NaN) + 2 * room);
    // The southern wall is low at its foot, so there it ends with the building.
    expect(shadow?.h).toBeGreaterThanOrEqual((heights?.frame.h ?? NaN) + room);
    expect(shadow?.w).toBeLessThanOrEqual((heights?.frame.w ?? 0) + 2 * room + 40);
  });

  it.each(TYPES)(
    '%s has one that fits each of its pictures, at every stage and in motion',
    (type) => {
      const { w, h } = RELIEF.of(type)?.frame ?? { w: 0, h: 0 };
      const pictures = [...FRAMES].filter(([name]) => name === type || name.startsWith(`${type}-`));
      expect(pictures.length).toBeGreaterThan(0);
      // Of half the size.
      const half = (length: number) => Math.ceil(length / RELIEF_SCALE);
      for (const [name, frame] of pictures)
        expect([name, half(frame.w), half(frame.h)]).toEqual([name, w, h]);
    },
  );

  it('has no pits elsewhere', () => {
    const deep = TYPES.filter((type) => (RELIEF.of(type)?.least ?? 0) < 0);
    expect(deep.sort()).toEqual(['deep_extractor', 'demon_forge', 'extractor', 'gate', 'maw']);
  });

  it.each(TYPES)(
    '%s has a shadow in parts, which leave out only what it hides and faint fringes',
    (type) => {
      const heights = RELIEF.of(type);
      const whole = FRAMES.get(shadowName(type));
      if (!heights || !whole) throw new Error('No shadow');
      const drawn = new Uint8Array(whole.w * whole.h);
      for (const { frame, x, y } of heights.shadow) {
        const { w, h } = FRAMES.get(frame) ?? { w: 0, h: 0 };
        for (let v = 0; v < h; v++)
          for (let u = 0; u < w; u++) {
            const at = (y / RELIEF_SCALE + v) * whole.w + x / RELIEF_SCALE + u;
            drawn[at] = (drawn[at] ?? 0) + 1;
          }
      }
      // Twice would be too dark.
      expect(Math.max(...drawn)).toBe(1);
      const start = SHADOW_START / RELIEF_SCALE;
      const wrong: string[] = [];
      drawn.forEach((times, i) => {
        if (times || darknessAt(whole, i) < 100) return;
        const [x, y] = [(i % whole.w) - start, Math.floor(i / whole.w) - start];
        const south = y - heights.frame.h + (BUILDINGS[type].size * TILE_SIZE) / RELIEF_SCALE;
        if (RELIEF.at(type, x * RELIEF_SCALE, south * RELIEF_SCALE) === null)
          wrong.push(`${x},${y}`);
      });
      expect(wrong).toEqual([]);
      const size = drawn.reduce((sum, times) => sum + times, 0);
      // Poles hide next to nothing.
      if (!heights.isUpright) expect(size).toBeLessThan(0.85 * drawn.length);
    },
  );

  it('has the hammer of the Demon Forge and the arm of the Assembler above what they work on', () => {
    expect(RELIEF.at('demon_forge', 192, 195)).toBeGreaterThan(60);
    // The anvil.
    expect(RELIEF.at('demon_forge', 170, 262)).toBeLessThan(10);
    expect(RELIEF.at('assembler', 96, 61)).toBeGreaterThan(30);
    // The floor.
    expect(RELIEF.at('assembler', 96, 130)).toBe(8);
  });

  it('knows roof, wall and ground, and what is flat', () => {
    expect(RELIEF.at('engine', TOWER.x, TOWER.y)).toBe(112);
    // The foot of the southern wall.
    expect(RELIEF.at('engine', 256, 500)).toBeLessThan(15);
    // Beside the chimney of a Furnace, on its tiles, and outside them.
    expect(RELIEF.at('furnace', 30, 0)).toBeNull();
    expect(RELIEF.at('furnace', -5, 60)).toBeNull();
    expect(RELIEF.at('furnace', 128, 60)).toBeNull();
    expect(RELIEF.at('conveyor', 30, 30)).toBeNull();
    expect(RELIEF.of('conveyor')).toBeNull();
  });
});

describe('raisedUnder', () => {
  it.each([
    ['in the middle of the map', 200],
    ['across the line where the belt meets itself', 382],
  ])('finds the Engine at its tower, where the ground behind it is seen otherwise, %s', (_, x) => {
    const engine = engineAt(x, 58);
    const eye = view(x + 4, 62);
    const [east, south] = [x * TILE_SIZE + HORN.x, 58 * TILE_SIZE + HORN.y];
    const height = RELIEF.at('engine', HORN.x, HORN.y) ?? NaN;
    const seen = toScreen(eye, east, south, height);
    if (!seen) throw new Error('Out of view');
    // Without its height, a click there would go past it.
    expect((underPoint(eye, seen.x, seen.y)?.y ?? NaN) / TILE_SIZE).toBeLessThan(58);
    const world = worldOf(engine);
    const tile = raisedUnder(eye, seen, up, GRID, world);
    expect(tile && world(tile.x, tile.y)).toBe(engine);
    expect(raisedUnder(eye, seen, { ...up, share: 0 }, GRID, world)).toBeNull();
  });

  it('takes what hides the other, and leaves the ground alone', () => {
    // The chimney of the southern one stands before the northern one.
    const north: Located = { type: 'furnace', x: 100, y: 58, rotation: 0 };
    const south: Located = { ...north, y: 60 };
    const eye = view(101, 61);
    const world = worldOf(north, south);
    const chimney = { x: 103, y: 4 };
    const height = RELIEF.at('furnace', chimney.x, chimney.y) ?? NaN;
    expect(height).toBeGreaterThan(90);
    const at = toScreen(eye, 100 * TILE_SIZE + chimney.x, 60 * TILE_SIZE + chimney.y, height);
    if (!at) throw new Error('Out of view');
    const tile = raisedUnder(eye, at, up, GRID, world);
    expect(tile && world(tile.x, tile.y)).toBe(south);
    const beside = toScreen(eye, 104 * TILE_SIZE, 61 * TILE_SIZE);
    expect(beside && raisedUnder(eye, beside, up, GRID, world)).toBeNull();
  });

  it.each(['power_pole', 'infernal_pole'] as const)('finds a %s, but not through it', (type) => {
    const pole: Located = { type, x: 100, y: 60, rotation: 0 };
    const eye = view(101, 62);
    const world = worldOf(pole);
    // On its western arm.
    const [x, y] = [100 * TILE_SIZE + 16, 60 * TILE_SIZE - 14];
    const height = RELIEF.at(type, 16, -14) ?? NaN;
    expect(height).toBeGreaterThan(55);
    const under = (lift: number) => {
      const at = toScreen(eye, x, y, lift);
      return at && raisedUnder(eye, at, up, GRID, world);
    };
    expect(under(height)).toEqual({ x: 100, y: 60 });
    // Below the arm there is only air.
    expect(under(5)).toBeNull();
  });

  it('takes the southern one where both are equally high, as it is drawn over the other', () => {
    const north: Located = { type: 'furnace', x: 100, y: 58, rotation: 0 };
    const south: Located = { ...north, y: 60 };
    // The picture of the southern one reaches over the tiles of the northern one.
    const relief = { most: 40, at: () => 40, of: () => null } as unknown as typeof RELIEF;
    const eye = view(101, 60, 0);
    const at = toScreen(eye, 101 * TILE_SIZE, 60 * TILE_SIZE - 4, 40);
    if (!at) throw new Error('Out of view');
    const world = worldOf(north, south);
    const tile = raisedUnder(eye, at, { ...up, relief }, GRID, world);
    expect(tile && world(tile.x, tile.y)).toBe(south);
  });

  it('agrees with the picture when looking straight down, and while buildings rise', () => {
    const engine = engineAt(100, 58);
    for (const share of [0.3, 1]) {
      const eye = view(96, 60, 0);
      const at = toScreen(eye, 100 * TILE_SIZE + TOWER.x, 58 * TILE_SIZE + TOWER.y, 112 * share);
      if (!at) throw new Error('Out of view');
      const tile = raisedUnder(eye, at, { ...up, share }, GRID, worldOf(engine));
      expect(tile).toEqual({ x: 101, y: 58 });
    }
  });
});

describe('how far buildings stand up', () => {
  it('sinks within a fifth of a second and rises again, from where it is', () => {
    const lift = new Lift();
    // At once when a game is opened.
    expect(lift.update(true, 16)).toBe(1);
    const halfway = lift.update(false, 100);
    expect(halfway).toBeCloseTo(0.5);
    expect(lift.update(false, 50)).toBeLessThan(halfway);
    expect(lift.update(false, 50)).toBe(0);
    expect(lift.update(true, 0)).toBe(0);
    expect(lift.update(true, 100)).toBeCloseTo(0.5);
    expect(lift.update(true, 5000)).toBe(1);
  });

  it('makes them flat from afar', () => {
    const nearness = [2, 1, 0.5, 0.375, 0.25, 0.1].map((zoom) =>
      // On the equator.
      nearnessOf({ ...view(0, 62), altitude: altitudeAt(zoom, 900) }),
    );
    [1, 1, 1, 0.5, 0, 0].forEach((much, i) => expect(nearness[i]).toBeCloseTo(much, 5));
  });

  it.each([720, 1080, 1440, 2160])(
    'makes them flat when the whole planet is in view, in a window %s pixels high',
    (height) => {
      const screen = { width: (height * 16) / 9, height, ratio: 1 };
      expect(nearnessOf({ ...view(0, 62), ...screen, altitude: altitudeOfWhole(screen) })).toBe(0);
    },
  );

  it('takes fewer slices where a building is small on the screen', () => {
    const risesAt = (zoom: number, ratio = 1) =>
      riseFor({ ...view(0, 62), altitude: altitudeAt(zoom, 900) * 1.0001, ratio });
    expect([2, 1, 0.5, 0.25].map((zoom) => risesAt(zoom))).toEqual([1, 1, 2, 4]);
    expect(risesAt(0.5, 2)).toBe(1);
  });
});
