import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Frame } from '../../src/game/render/atlas';
import { Packer, STRIDE } from '../../src/game/render/batch';

const frames = new Map<string, Frame>([
  ['small', { sheet: 0, x: 8, y: 16, w: 64, h: 32 }],
  ['other', { sheet: 3, x: 100, y: 200, w: 10, h: 20 }],
]);

const instance = (packer: Packer, index: number) =>
  Array.from(packer.data.subarray(index * STRIDE, (index + 1) * STRIDE));

afterEach(() => vi.restoreAllMocks());

describe('Packer', () => {
  it('packs place, part of the sheet, colour and sheet, with the middle as origin', () => {
    const packer = new Packer(frames);
    packer.add('small', 1000, 500);
    packer.add('other', 10, 20);
    expect(packer.count).toBe(2);
    expect(instance(packer, 0)).toEqual([968, 484, 64, 32, 8, 16, 64, 32, 1, 1, 1, 1, 0]);
    expect(instance(packer, 1)).toEqual([5, 10, 10, 20, 100, 200, 10, 20, 1, 1, 1, 1, 3]);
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
    const values = instance(packer, 0);
    expect(values.slice(0, 4)).toEqual([100, 36, 128, 64]);
    expect(values[8]).toBeCloseTo(0.5);
    expect(values[9]).toBeCloseTo((0x80 / 255) * 0.5);
    expect(values.slice(10, 12)).toEqual([0, 0.5]);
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
      expect(instance(packer, 1)[12]).toBe(3);
    }
    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0]?.[0]).toContain('gone');
  });

  it('grows without losing what it has, and is empty after clear', () => {
    const packer = new Packer(frames);
    for (let i = 0; i < 5000; i++) packer.add('small', i, 0);
    expect(packer.count).toBe(5000);
    expect(instance(packer, 0)[0]).toBe(-32);
    expect(instance(packer, 4999)[0]).toBe(4967);
    packer.clear();
    expect(packer.count).toBe(0);
    expect(packer.runs).toEqual([]);
  });
});
