import { describe, expect, test } from 'vitest';
import { itemPoint } from '../../src/game/itemPath';
import type { Rotation } from '../../src/shared/building';
import { ahead } from '../../src/world/ports';

const rotations: Rotation[] = [0, 1, 2, 3];

describe('itemPoint', () => {
  test('runs through the middle of the tile', () => {
    expect(itemPoint({ x: 5, y: 5, rotation: 0 }, 0, 0)).toEqual({ x: 5, y: 5.5 });
    expect(itemPoint({ x: 5, y: 5, rotation: 0 }, 128, 0)).toEqual({ x: 5.5, y: 5.5 });
    expect(itemPoint({ x: 5, y: 5, rotation: 1 }, 256, 0)).toEqual({ x: 5.5, y: 6 });
  });

  test.each(rotations)('from rotation %i, no jump into the next conveyor on any side', (first) => {
    const from = { x: 5, y: 5, rotation: first };
    const end = itemPoint(from, 256, 0);
    for (const [turn, side] of [
      [0, 0],
      [3, 1],
      [1, 2],
    ] as const) {
      // A conveyor entered from its left faces one quarter turn back from the item's direction.
      const next = { ...ahead(from, first), rotation: ((first + turn) % 4) as Rotation };
      expect(itemPoint(next, 0, side)).toEqual(end);
      // Drawn between two ticks, an item may still be on the tile before.
      expect(itemPoint(next, -16, side)).toEqual(itemPoint(from, 240, 0));
      expect(itemPoint(next, 128, side)).toEqual({ x: next.x + 0.5, y: next.y + 0.5 });
    }
  });
});
