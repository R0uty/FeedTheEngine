import { describe, expect, it } from 'vitest';
import { cutFor, LONGEST } from '../../src/game/render/cut';
import { altitudeAt, type BallView } from '../../src/game/render/projection';
import { ShapeList, STRIDE } from '../../src/game/render/shapes';

const shape = (list: ShapeList, index: number) =>
  Array.from(list.data.subarray(index * STRIDE, (index + 1) * STRIDE));

/** The last six numbers: all of it is one piece, and lies on the ground. */
const ALL = [-1, -1, 1, 1, 0, 0];

describe('ShapeList', () => {
  it('makes a box along each piece of a line, without joints', () => {
    const list = new ShapeList();
    const points = [
      { x: 0, y: 0 },
      { x: 30, y: 40 },
      { x: 30, y: 40 },
      { x: 30, y: 60 },
    ];
    list.line(points, 4, 0xff0080, 0.5);
    // The piece without a length has no direction and is left out.
    expect(list.count).toBe(2);
    const [x, y, alongX, alongY, ...rest] = shape(list, 0);
    expect([x, y]).toEqual([15, 20]);
    expect(alongX).toBeCloseTo(0.6);
    expect(alongY).toBeCloseTo(0.8);
    expect(rest.slice(0, 4)).toEqual([25, 2, 0, 0]);
    expect(rest.slice(4, 6)).toEqual([1, 0]);
    expect(rest[6]).toBeCloseTo(0x80 / 255);
    expect(rest.slice(7)).toEqual([0.5, 0.5, 0.5, ...ALL]);
    expect(shape(list, 1).slice(0, 8)).toEqual([30, 50, 0, 1, 10, 2, 0, 0]);
  });

  it('keeps how high a line is at both ends of each piece', () => {
    const list = new ShapeList();
    list.line(
      [
        { x: 0, y: 0, lift: 9 },
        { x: 5, y: 0, lift: 4 },
        { x: 9, y: 0 },
      ],
      1,
      0,
    );
    expect([0, 1].map((i) => shape(list, i).slice(-2))).toEqual([
      [9, 4],
      [4, 0],
    ]);
  });

  it('draws an outline along the middle of its line', () => {
    const list = new ShapeList();
    list.outline(100, 200, 60, 40, 6, 0xffffff);
    expect(shape(list, 0)).toEqual([130, 220, 1, 0, 30, 20, 3, 0, 1, 1, 1, 1, 1, 1, ...ALL]);
  });

  it('makes circles and rings of boxes with round corners', () => {
    const list = new ShapeList();
    list.circle(10, 20, 8, 0, 0.25);
    list.ring(10, 20, 8, 2, 0);
    expect(shape(list, 0)).toEqual([10, 20, 1, 0, 8, 8, 0, 8, 0, 0, 0, 0.25, 0.25, 0.25, ...ALL]);
    expect(shape(list, 1)).toEqual([10, 20, 1, 0, 8, 8, 1, 8, 0, 0, 0, 1, 1, 1, ...ALL]);
  });

  it('makes a rectangle of two triangles, and gives each corner its own opacity', () => {
    const list = new ShapeList();
    list.rect(1, 2, 10, 20, 0xffffff, 0.5);
    list.triangle({ x: 1, y: 2 }, { x: 3, y: 4 }, { x: 5, y: 6 }, 0x00ff00, [0, 0.25, 1]);
    expect(list.count).toBe(3);
    expect(shape(list, 0)).toEqual([1, 2, 11, 2, 1, 22, 0, -1, 1, 1, 1, 0.5, 0.5, 0.5, ...ALL]);
    expect(shape(list, 1)).toEqual([11, 2, 1, 22, 11, 22, 0, -1, 1, 1, 1, 0.5, 0.5, 0.5, ...ALL]);
    expect(shape(list, 2)).toEqual([1, 2, 3, 4, 5, 6, 0, -1, 0, 1, 0, 0, 0.25, 1, ...ALL]);
  });

  it('keeps everything until it is cleared, however much that is', () => {
    const list = new ShapeList();
    for (let i = 0; i < 3000; i++) list.circle(i, 0, 1, 0);
    expect(list.count).toBe(3000);
    expect(shape(list, 0)[0]).toBe(0);
    expect(shape(list, 2999)[0]).toBe(2999);
    list.clear();
    expect(list.count).toBe(0);
  });
});

describe('ShapeList on a ball', () => {
  const view: BallView = {
    kind: 'ball',
    x: 383 * 64,
    y: 60 * 64,
    altitude: altitudeAt(0.5, 900),
    tilt: 0,
    width: 1600,
    height: 900,
    ratio: 1,
  };
  const listFor = (at: Partial<BallView> = {}) => {
    const list = new ShapeList();
    list.cut = cutFor({ ...view, ...at });
    return list;
  };
  const shapes = (list: ShapeList) => Array.from({ length: list.count }, (_, i) => shape(list, i));

  it('cuts a circle into pieces of at most two tiles, which fill it and keep its form', () => {
    const list = listFor();
    const radius = 5 * 64;
    // The middle of the view is close to the line where the belt meets itself.
    list.circle(3 * 64, 60 * 64, radius, 0xffffff, 0.5);
    const pieces = shapes(list);
    expect(pieces).toHaveLength(25);
    for (const piece of pieces) {
      expect(piece.slice(0, 14)).toEqual(pieces[0]?.slice(0, 14));
      const [left, top, right, bottom] = piece.slice(14) as [number, number, number, number];
      expect((right - left) * radius).toBeLessThanOrEqual(LONGEST + 1e-3);
      expect((bottom - top) * radius).toBeLessThanOrEqual(LONGEST + 1e-3);
    }
    const area = (piece: number[]) =>
      ((piece[16] ?? 0) - (piece[14] ?? 0)) * ((piece[17] ?? 0) - (piece[15] ?? 0));
    expect(pieces.reduce((sum, piece) => sum + area(piece), 0)).toBeCloseTo(4);
  });

  it('cuts a rectangle and a long line, but not a short one', () => {
    const list = listFor();
    list.rect(0, 60 * 64, 8 * 64, 4 * 64, 0xffffff);
    expect(list.count).toBe(4 * 2 * 2);
    list.clear();
    const line = (length: number) =>
      list.line(
        [
          { x: 0, y: 60 * 64 },
          { x: length * 64, y: 60 * 64 },
        ],
        4,
        0xffffff,
      );
    line(1.9);
    expect(list.count).toBe(1);
    line(5.9);
    expect(list.count).toBe(4);
  });

  it('packs only the pieces that can be seen', () => {
    const list = listFor({ altitude: altitudeAt(2, 900) });
    // Only a small part of it is on the screen.
    list.rect(300 * 64, 30 * 64, 100 * 64, 60 * 64, 0xffffff);
    expect(list.count).toBeGreaterThan(0);
    expect(list.count).toBeLessThan(200);
    list.clear();
    list.circle(191 * 64, 60 * 64, 500, 0xffffff);
    expect(list.count).toBe(0);
  });
});
