import { expect, test } from 'vitest';
import type { Rotation } from '../../src/shared/building';
import { inputPorts, outputPort } from '../../src/world/ports';

// For a 2 x 2 furnace at 10, 10: the tile outside the port and the direction of travel.
test.each<[Rotation, object, object]>([
  [0, { x: 9, y: 10, direction: 0 }, { x: 12, y: 10, direction: 0 }],
  [1, { x: 11, y: 9, direction: 1 }, { x: 11, y: 12, direction: 1 }],
  [2, { x: 12, y: 11, direction: 2 }, { x: 9, y: 11, direction: 2 }],
  [3, { x: 10, y: 12, direction: 3 }, { x: 10, y: 9, direction: 3 }],
])('ports turn with the building: rotation %i', (rotation, input, output) => {
  const furnace = { type: 'furnace', x: 10, y: 10, rotation } as const;
  expect(inputPorts(furnace)).toEqual([input]);
  expect(outputPort(furnace)).toEqual(output);
});

test('an extractor has no input', () => {
  const extractor = { type: 'extractor', x: 10, y: 10, rotation: 0 } as const;
  expect(inputPorts(extractor)).toEqual([]);
  expect(outputPort(extractor)).toEqual({ x: 12, y: 10, direction: 0 });
});
