import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Frame } from '../../src/game/render/atlas';
import { Packer, STRIDE } from '../../src/game/render/batch';
import { cutFor, LONGEST } from '../../src/game/render/cut';
import { altitudeAt } from '../../src/game/render/projection';

const frames = new Map<string, Frame>([
  ['small', { sheet: 0, x: 8, y: 16, w: 64, h: 32 }],
  ['engine', { sheet: 1, x: 0, y: 0, w: 544, h: 560 }],
  ['other', { sheet: 3, x: 100, y: 200, w: 10, h: 20 }],
]);

/** The numbers of the upper left, upper right, lower left and lower right corner. */
const corners = (packer: Packer, index: number) =>
  [0, 1, 2, 3].map((corner) => {
    const start = (index * 4 + corner) * STRIDE;
    return Array.from(packer.data.subarray(start, start + STRIDE));
  });

afterEach(() => vi.restoreAllMocks());

describe('Packer', () => {
  it('packs place, place on the sheet, colour, sheet, density and height, with the middle as origin', () => {
    const packer = new Packer(frames);
    packer.add('small', 1000, 500);
    packer.add('other', 10, 20, { lift: 7 });
    expect(packer.count).toBe(2);
    expect(corners(packer, 0)).toEqual([
      [968, 484, 8, 16, 1, 1, 1, 1, 0, 1, 0],
      [1032, 484, 72, 16, 1, 1, 1, 1, 0, 1, 0],
      [968, 516, 8, 48, 1, 1, 1, 1, 0, 1, 0],
      [1032, 516, 72, 48, 1, 1, 1, 1, 0, 1, 0],
    ]);
    expect(corners(packer, 1)).toEqual([
      [5, 10, 100, 200, 1, 1, 1, 1, 3, 1, 7],
      [15, 10, 110, 200, 1, 1, 1, 1, 3, 1, 7],
      [5, 30, 100, 220, 1, 1, 1, 1, 3, 1, 7],
      [15, 30, 110, 220, 1, 1, 1, 1, 3, 1, 7],
    ]);
  });

  it('applies origin, scale, tint and alpha, the colour premultiplied', () => {
    const packer = new Packer(frames);
    packer.add('small', 100, 100, {
      originX: 0,
      originY: 1,
      scale: 2,
      tint: 0xff8000,
      alpha: 0.5,
    });
    const all = corners(packer, 0);
    expect(all.map((values) => values.slice(0, 2))).toEqual([
      [100, 36],
      [228, 36],
      [100, 100],
      [228, 100],
    ]);
    for (const values of all) {
      expect(values[4]).toBeCloseTo(0.5);
      expect(values[5]).toBeCloseTo((0x80 / 255) * 0.5);
      expect(values.slice(6, 8)).toEqual([0, 0.5]);
      // Twice as large, so half as many pixels of the sheet for each unit.
      expect(values[9]).toBe(0.5);
    }
  });

  it('keeps the order and starts a run only where the blend changes', () => {
    const packer = new Packer(frames);
    packer.add('small', 0, 0);
    packer.add('other', 0, 0, { blend: 'normal' });
    packer.add('small', 0, 0, { blend: 'add' });
    packer.add('small', 0, 0);
    expect(packer.runs).toEqual([
      { blend: 'normal', first: 0, count: 2 },
      { blend: 'add', first: 2, count: 1 },
      { blend: 'normal', first: 3, count: 1 },
    ]);
  });

  it('reports an unknown name once, leaves it out and draws what follows', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const packer = new Packer(frames);
    for (let frame = 0; frame < 2; frame++) {
      packer.clear();
      packer.add('small', 0, 0);
      packer.add('gone', 0, 0, { blend: 'add' });
      packer.add('other', 0, 0);
      expect(packer.count).toBe(2);
      expect(packer.runs).toEqual([{ blend: 'normal', first: 0, count: 2 }]);
      expect(corners(packer, 1)[0]?.[8]).toBe(3);
    }
    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0]?.[0]).toContain('gone');
  });

  it('grows without losing what it has, and is empty after clear', () => {
    const packer = new Packer(frames);
    for (let i = 0; i < 5000; i++) packer.add('small', i, 0);
    expect(packer.count).toBe(5000);
    expect(corners(packer, 0)[0]?.[0]).toBe(-32);
    expect(corners(packer, 4999)[0]?.[0]).toBe(4967);
    packer.clear();
    expect(packer.count).toBe(0);
    expect(packer.runs).toEqual([]);
  });
});

describe('Packer on a ball', () => {
  const cut = cutFor({
    kind: 'ball',
    x: 0,
    y: 60 * 64,
    altitude: altitudeAt(1, 900),
    tilt: 0,
    width: 1600,
    height: 900,
    ratio: 1,
  });

  it('cuts the Engine into pieces that share their corners, on the ground and on the sheet', () => {
    const packer = new Packer(frames);
    packer.cut = cut;
    packer.add('engine', 0, 60 * 64, { alpha: 0.5 });
    expect(packer.count).toBe(25);
    expect(packer.runs).toEqual([{ blend: 'normal', first: 0, count: 25 }]);
    const pieces = Array.from({ length: 25 }, (_, i) => corners(packer, i));
    for (const piece of pieces) {
      const [first, , , last] = piece;
      expect((last?.[0] ?? NaN) - (first?.[0] ?? NaN)).toBeLessThanOrEqual(LONGEST);
      expect((last?.[1] ?? NaN) - (first?.[1] ?? NaN)).toBeLessThanOrEqual(LONGEST);
      expect((last?.[2] ?? NaN) - (first?.[2] ?? NaN)).toBeCloseTo(544 / 5, 3);
    }
    // To the last bit, or a gap would open.
    const names = new Set(pieces.flat().map((corner) => corner.slice(0, 4).join()));
    expect(names.size).toBe(36);
    // Together they are the whole picture.
    expect(pieces[0]?.[0]?.slice(0, 4)).toEqual([-272, 3560, 0, 0]);
    expect(pieces[24]?.[3]?.slice(0, 4)).toEqual([272, 4120, 544, 560]);
  });

  it('leaves out the pieces beside the screen, and leaves small pictures in one', () => {
    const packer = new Packer(frames);
    packer.cut = cut;
    packer.add('engine', 850, 60 * 64);
    const { count } = packer;
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThan(25);
    packer.add('small', 0, 60 * 64);
    expect(packer.count).toBe(count + 1);
    // Behind the horizon.
    packer.add('engine', 192 * 64, 60 * 64);
    expect(packer.count).toBe(count + 1);
    expect(packer.runs).toEqual([{ blend: 'normal', first: 0, count: count + 1 }]);
  });
});
