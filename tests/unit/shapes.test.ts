import { describe, expect, it } from 'vitest';
import { ShapeList, STRIDE } from '../../src/game/render/shapes';

const shape = (list: ShapeList, index: number) =>
  Array.from(list.data.subarray(index * STRIDE, (index + 1) * STRIDE));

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
    expect(rest.slice(7)).toEqual([0.5, 0.5, 0.5]);
    expect(shape(list, 1).slice(0, 8)).toEqual([30, 50, 0, 1, 10, 2, 0, 0]);
  });

  it('draws an outline along the middle of its line', () => {
    const list = new ShapeList();
    list.outline(100, 200, 60, 40, 6, 0xffffff);
    expect(shape(list, 0)).toEqual([130, 220, 1, 0, 30, 20, 3, 0, 1, 1, 1, 1, 1, 1]);
  });

  it('makes circles and rings of boxes with round corners', () => {
    const list = new ShapeList();
    list.circle(10, 20, 8, 0, 0.25);
    list.ring(10, 20, 8, 2, 0);
    expect(shape(list, 0)).toEqual([10, 20, 1, 0, 8, 8, 0, 8, 0, 0, 0, 0.25, 0.25, 0.25]);
    expect(shape(list, 1)).toEqual([10, 20, 1, 0, 8, 8, 1, 8, 0, 0, 0, 1, 1, 1]);
  });

  it('makes a rectangle of two triangles, and gives each corner its own opacity', () => {
    const list = new ShapeList();
    list.rect(1, 2, 10, 20, 0xffffff, 0.5);
    list.triangle({ x: 1, y: 2 }, { x: 3, y: 4 }, { x: 5, y: 6 }, 0x00ff00, [0, 0.25, 1]);
    expect(list.count).toBe(3);
    expect(shape(list, 0)).toEqual([1, 2, 11, 2, 1, 22, 0, -1, 1, 1, 1, 0.5, 0.5, 0.5]);
    expect(shape(list, 1)).toEqual([11, 2, 1, 22, 11, 22, 0, -1, 1, 1, 1, 0.5, 0.5, 0.5]);
    expect(shape(list, 2)).toEqual([1, 2, 3, 4, 5, 6, 0, -1, 0, 1, 0, 0, 0.25, 1]);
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
