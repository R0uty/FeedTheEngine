import { describe, expect, test } from 'vitest';
import { gridOf } from '../../src/world/grid';

describe('the grid of a belt', () => {
  const grid = gridOf('belt');

  test('is 384 tiles around and 124 from north to south', () => {
    expect(grid).toMatchObject({ width: 384, height: 124, wraps: true });
  });

  test('takes the shorter way across the meeting line', () => {
    expect(grid.across(383, 0)).toBe(1);
    expect(grid.across(0, 383)).toBe(-1);
    expect(grid.across(0, 192)).toBe(192);
    expect(grid.across(0, 193)).toBe(-191);
    expect(grid.across(100, 90)).toBe(-10);
    expect(grid.across(5, 5)).toBe(0);
    expect(grid.across(767, 0, 2)).toBe(1);
    expect(grid.across(0, 767, 2)).toBe(-1);
    expect(grid.across(383.5, 1)).toBe(1.5);
  });

  test('has one name for each column and one number for each tile', () => {
    expect([-1, 0, 383, 384, -384, 800].map((x) => grid.column(x))).toEqual([
      383, 0, 383, 0, 0, 32,
    ]);
    expect([-1, 768, 769].map((x) => grid.column(x, 2))).toEqual([767, 0, 1]);
    expect(grid.key(384, 5)).toBe(grid.key(0, 5));
    expect(grid.key(-1, 5)).toBe(5 * 384 + 383);
    expect(grid.key(3, 123)).toBe(123 * 384 + 3);
  });

  test('ends in the north and in the south', () => {
    expect(grid.key(3, -1)).toBe(-1);
    expect(grid.key(3, 124)).toBe(-1);
  });
});

test.each(['square', 'round'] as const)('the grid of a %s map wraps nothing', (map) => {
  const grid = gridOf(map);
  expect(grid).toMatchObject({ width: 256, height: 256, wraps: false });
  expect(grid.across(255, 0)).toBe(-255);
  expect(grid.across(511, 0, 2)).toBe(-511);
  expect([-1, 256].map((x) => grid.column(x))).toEqual([-1, 256]);
  expect(grid.key(255, 1)).toBe(511);
  for (const [x, y] of [
    [-1, 5],
    [256, 5],
    [5, -1],
    [5, 256],
  ] as const)
    expect(grid.key(x, y)).toBe(-1);
});
