import { describe, expect, test } from 'vitest';
import type { Placement } from '../../src/shared/building';
import { planBeltLine, tilesBetween } from '../../src/world/beltLine';
import { gridOf } from '../../src/world/grid';

const FLAT = gridOf('square');
const BELT = gridOf('belt');
const arrows = ['>', 'v', '<', '^'];
const show = (line: Placement[]) =>
  line.map(({ x, y, rotation }) => `${x},${y}${arrows[rotation]}`).join(' ');

describe('planBeltLine', () => {
  test('a single tile uses the chosen rotation', () => {
    expect(show(planBeltLine({ x: 3, y: 4 }, { x: 3, y: 4 }, 3, false, FLAT))).toBe('3,4^');
  });

  test.each([
    [{ x: 2, y: 0 }, '0,0> 1,0> 2,0>'],
    [{ x: 0, y: 2 }, '0,0v 0,1v 0,2v'],
    [{ x: -2, y: 0 }, '0,0< -1,0< -2,0<'],
    [{ x: 0, y: -2 }, '0,0^ 0,-1^ 0,-2^'],
  ])('a straight line to %o follows the drag, not the chosen rotation', (to, expected) => {
    expect(show(planBeltLine({ x: 0, y: 0 }, to, 1, false, FLAT))).toBe(expected);
  });

  test('a bend runs along the longer side first and turns on the corner tile', () => {
    expect(show(planBeltLine({ x: 0, y: 0 }, { x: 2, y: 1 }, 0, false, FLAT))).toBe(
      '0,0> 1,0> 2,0v 2,1v',
    );
    expect(show(planBeltLine({ x: 0, y: 0 }, { x: 1, y: 2 }, 0, false, FLAT))).toBe(
      '0,0v 0,1v 0,2> 1,2>',
    );
  });

  test('the bend can be flipped', () => {
    expect(show(planBeltLine({ x: 0, y: 0 }, { x: 2, y: 1 }, 0, true, FLAT))).toBe(
      '0,0v 0,1> 1,1> 2,1>',
    );
  });

  test('takes the shorter way around a belt, with every tile facing the next', () => {
    const line = (from: number, to: number, y = 7) =>
      show(planBeltLine({ x: from, y: 7 }, { x: to, y }, 1, false, BELT));
    expect(line(380, 4)).toBe('380,7> 381,7> 382,7> 383,7> 0,7> 1,7> 2,7> 3,7> 4,7>');
    expect(line(1, 382)).toBe('1,7< 0,7< 383,7< 382,7<');
    expect(line(382, 1, 8)).toBe('382,7> 383,7> 0,7> 1,7v 1,8v');
  });
});

test('the tiles between two others lie on the shorter way', () => {
  const between = (from: number, to: number) =>
    tilesBetween({ x: from, y: 5 }, { x: to, y: 6 }, BELT).map(({ x, y }) => `${x},${y}`);
  expect(between(382, 1)).toEqual(['382,5', '383,5', '0,6', '1,6']);
  expect(between(100, 101)).toEqual(['100,5', '101,6']);
  expect(tilesBetween({ x: 255, y: 0 }, { x: 0, y: 0 }, FLAT)).toHaveLength(256);
});
