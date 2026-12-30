import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Frame } from '../../src/game/render/atlas';
import { Packer, STRIDE } from '../../src/game/render/batch';

const frames = new Map<string, Frame>([
  ['small', { sheet: 0, x: 8, y: 16, w: 64, h: 32 }],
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
  it('packs place, place on the sheet, colour, sheet and density, with the middle as origin', () => {
    const packer = new Packer(frames);
    packer.add('small', 1000, 500);
    packer.add('other', 10, 20);
    expect(packer.count).toBe(2);
    expect(corners(packer, 0)).toEqual([
      [968, 484, 8, 16, 1, 1, 1, 1, 0, 1],
      [1032, 484, 72, 16, 1, 1, 1, 1, 0, 1],
      [968, 516, 8, 48, 1, 1, 1, 1, 0, 1],
      [1032, 516, 72, 48, 1, 1, 1, 1, 0, 1],
    ]);
    expect(corners(packer, 1)).toEqual([
      [5, 10, 100, 200, 1, 1, 1, 1, 3, 1],
      [15, 10, 110, 200, 1, 1, 1, 1, 3, 1],
      [5, 30, 100, 220, 1, 1, 1, 1, 3, 1],
      [15, 30, 110, 220, 1, 1, 1, 1, 3, 1],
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
