import { describe, expect, it } from 'vitest';
import { rowsToSend, TileGrid } from '../../src/game/render/groundPass';

describe('TileGrid', () => {
  it('has nothing at first, and nothing outside', () => {
    const grid = new TileGrid(3, 2);
    for (const [x, y] of [
      [0, 0],
      [2, 1],
      [-1, 0],
      [3, 0],
      [0, 2],
      [0, -1],
    ] as const)
      expect(grid.get(x, y)).toBe(-1);
  });

  it('keeps tiles, also those beyond a byte, and takes them away again', () => {
    const grid = new TileGrid(3, 2);
    grid.set(2, 0, 0);
    grid.set(0, 1, 277, 1);
    expect([0, 1].flatMap((y) => [0, 1, 2].map((x) => grid.get(x, y)))).toEqual([
      -1, -1, 0, 277, -1, -1,
    ]);
    // What the shader reads: one more than the number, and the tint in the highest bit.
    expect(grid.cells).toEqual(new Uint16Array([0, 0, 1, 0x8000 | 278, 0, 0]));
    grid.set(0, 1, -1, 1);
    expect(grid.get(0, 1)).toBe(-1);
    expect(grid.cells).toEqual(new Uint16Array([0, 0, 1, 0, 0, 0]));
  });

  it('refuses a place outside, which would be one of another row', () => {
    const grid = new TileGrid(3, 2);
    expect(() => grid.set(-1, 1, 5)).toThrow(RangeError);
    expect(() => grid.set(3, 0, 5)).toThrow(RangeError);
    expect(() => grid.set(0, 2, 5)).toThrow(RangeError);
    expect(grid.cells.every((cell) => cell === 0)).toBe(true);
  });

  it('counts only what looks different as a change', () => {
    const grid = new TileGrid(4, 4);
    grid.set(1, 1, 7);
    const { revision } = grid;
    grid.set(1, 1, 7);
    grid.set(2, 2, -1, 1);
    expect(grid.revision).toBe(revision);
    grid.set(1, 1, 7, 1);
    expect(grid.revision).toBeGreaterThan(revision);
  });
});

describe('rowsToSend', () => {
  it('is what changed in any of the grids, neighbours together', () => {
    const grids = [new TileGrid(4, 8), new TileGrid(4, 8)] as const;
    grids[0].set(0, 5, 7);
    const everything = grids.map((tiles) => ({ tiles, revision: -1 }));
    expect(rowsToSend(everything)).toEqual([{ first: 0, count: 8 }]);

    const sent = grids.map((tiles) => ({ tiles, revision: tiles.revision }));
    expect(rowsToSend(sent)).toEqual([]);
    grids[0].set(1, 2, 7);
    grids[1].set(3, 3, 7);
    grids[1].set(3, 2, 7);
    grids[0].set(0, 7, 7);
    expect(rowsToSend(sent)).toEqual([
      { first: 2, count: 2 },
      { first: 7, count: 1 },
    ]);
    // A pass that starts anew needs everything, whatever another one has sent.
    expect(rowsToSend(everything)).toEqual([{ first: 0, count: 8 }]);
  });
});
