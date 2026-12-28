import { describe, expect, test } from 'vitest';
import type { Placement } from '../../src/shared/building';
import { planBeltLine } from '../../src/world/beltLine';

const arrows = ['>', 'v', '<', '^'];
const show = (line: Placement[]) =>
  line.map(({ x, y, rotation }) => `${x},${y}${arrows[rotation]}`).join(' ');

describe('planBeltLine', () => {
  test('a single tile uses the chosen rotation', () => {
    expect(show(planBeltLine({ x: 3, y: 4 }, { x: 3, y: 4 }, 3, false))).toBe('3,4^');
  });

  test.each([
    [{ x: 2, y: 0 }, '0,0> 1,0> 2,0>'],
    [{ x: 0, y: 2 }, '0,0v 0,1v 0,2v'],
    [{ x: -2, y: 0 }, '0,0< -1,0< -2,0<'],
    [{ x: 0, y: -2 }, '0,0^ 0,-1^ 0,-2^'],
  ])('a straight line to %o follows the drag, not the chosen rotation', (to, expected) => {
    expect(show(planBeltLine({ x: 0, y: 0 }, to, 1, false))).toBe(expected);
  });

  test('a bend runs along the longer side first and turns on the corner tile', () => {
    expect(show(planBeltLine({ x: 0, y: 0 }, { x: 2, y: 1 }, 0, false))).toBe(
      '0,0> 1,0> 2,0v 2,1v',
    );
    expect(show(planBeltLine({ x: 0, y: 0 }, { x: 1, y: 2 }, 0, false))).toBe(
      '0,0v 0,1v 0,2> 1,2>',
    );
  });

  test('the bend can be flipped', () => {
    expect(show(planBeltLine({ x: 0, y: 0 }, { x: 2, y: 1 }, 0, true))).toBe('0,0v 0,1> 1,1> 2,1>');
  });
});
