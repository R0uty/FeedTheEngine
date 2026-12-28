import { describe, expect, test } from 'vitest';
import type { Placement, Rotation } from '../../src/shared/building';
import type { ItemId } from '../../src/shared/items';
import type { Simulation } from '../../src/simulation/simulation';
import {
  at,
  beltItems,
  build,
  coreOf,
  editState,
  expectAccountsToBalance,
  fill,
  line,
  PLENTY,
  sandbox,
  ticks,
} from './factory';

const one = (type: Placement['type'], x: number, y: number, rotation: Rotation = 0): Placement => ({
  type,
  x,
  y,
  rotation,
});

/** A storage holding many items at the start of a line: it unloads as fast as a belt can carry. */
function supply(simulation: Simulation, ...stores: [x: number, y: number, item: ItemId][]) {
  return editState(simulation, (state) => {
    for (const building of state.planets.home.buildings)
      for (const [x, y, item] of stores)
        if (building.type === 'storage' && building.x === x && building.y === y)
          building.items = Array<ItemId>(2000).fill(item);
  });
}
const storedAt = (simulation: Simulation, x: number, y: number) => {
  const building = at(simulation, x, y);
  if (building.type !== 'storage') throw new Error('Not a storage');
  return building.items;
};

describe('storage', () => {
  test('takes 200 items of any kind and gives them out in the same order', () => {
    const simulation = sandbox();
    const [into, out] = [line([90, 100], [99, 100]), line([102, 100], [105, 100])];
    build(simulation, one('storage', 100, 100), ...into);
    let mixed = editState(simulation, (state) => {
      fill(state, into.slice(0, 5), 'coal');
      fill(state, into.slice(5), 'stone');
    });
    ticks(mixed, 400);
    const items = storedAt(mixed, 100, 100);
    expect(items).toEqual([...Array(20).fill('stone'), ...Array(20).fill('coal')]);
    build(mixed, ...out);
    ticks(mixed, 200);
    expect(beltItems(mixed, 105, 100).map(({ item }) => item)).toEqual(Array(5).fill('stone'));

    mixed = editState(simulation, (state) => {
      fill(state, into, 'coal');
      for (const b of state.planets.home.buildings)
        if (b.type === 'storage') b.items = Array<ItemId>(190).fill('coal');
    });
    ticks(mixed, 600);
    expect(storedAt(mixed, 100, 100)).toHaveLength(200);
  });
});

describe('splitter', () => {
  /** One full belt into a splitter with storages behind the given outputs. */
  function split(outputs: { front?: boolean; left?: boolean; right?: boolean }) {
    const simulation = sandbox();
    build(simulation, one('storage', 90, 100), ...line([92, 100], [99, 100]));
    build(simulation, one('splitter', 100, 100));
    if (outputs.front) build(simulation, ...line([101, 100], [104, 100]), one('storage', 105, 100));
    if (outputs.left) build(simulation, ...line([100, 99], [100, 96]), one('storage', 100, 94, 3));
    if (outputs.right)
      build(simulation, ...line([100, 101], [100, 104]), one('storage', 99, 105, 1));
    return supply(simulation, [90, 100, 'coal']);
  }
  const counts = (simulation: Simulation) =>
    (
      [
        [105, 100],
        [100, 94],
        [99, 105],
      ] as const
    ).map(([x, y]) => {
      const building = simulation.buildingAt(x, y);
      return building?.type === 'storage' ? building.items.length : null;
    });

  test('shares evenly between three outputs at full belt speed', () => {
    const simulation = split({ front: true, left: true, right: true });
    ticks(simulation, 1300);
    const [front = 0, left = 0, right = 0] = counts(simulation).map((n) => n ?? 0);
    expect(Math.max(front, left, right) - Math.min(front, left, right)).toBeLessThanOrEqual(1);
    const before = front + left + right;
    ticks(simulation, 400);
    const after = counts(simulation).reduce<number>((sum, n) => sum + (n ?? 0), 0);
    // 300 per minute.
    expect(after - before).toBeGreaterThanOrEqual(99);
    expect(after - before).toBeLessThanOrEqual(101);
  });

  test('skips an output that is missing or full, without losing speed', () => {
    const simulation = split({ left: true, right: true });
    ticks(simulation, 600);
    const [, left = 0, right = 0] = counts(simulation).map((n) => n ?? 0);
    expect(Math.abs(left - right)).toBeLessThanOrEqual(1);
    const full = editState(simulation, (state) => {
      for (const b of state.planets.home.buildings)
        if (b.type === 'storage' && b.y === 94) b.items = Array<ItemId>(200).fill('coal');
    });
    ticks(full, 200);
    const start = storedAt(full, 99, 105).length;
    ticks(full, 200);
    expect(storedAt(full, 99, 105).length - start).toBeGreaterThanOrEqual(49);
  });

  test('takes items only from behind', () => {
    const simulation = sandbox();
    const belt = line([100, 95], [100, 99]);
    build(simulation, one('splitter', 100, 100), ...belt, ...line([101, 100], [103, 100]));
    const fed = editState(simulation, (state) => fill(state, belt, 'coal'));
    ticks(fed, 200);
    // Up against something that is no conveyor, the last tile holds five: 256 down to 0.
    expect(beltItems(fed, 100, 99)).toHaveLength(5);
    expect(beltItems(fed, 101, 100)).toHaveLength(0);
  });

  test('merges evenly with a conveyor, although it has another way out', () => {
    // The splitter feeds the side of a belt whose rear is fed by a saturated line, and a dead end.
    const simulation = sandbox();
    build(simulation, one('storage', 90, 100), ...line([92, 100], [104, 100]));
    build(simulation, one('storage', 105, 100));
    build(simulation, one('storage', 98, 90, 1), ...line([99, 92], [99, 98]));
    build(simulation, one('splitter', 99, 99, 1), ...line([98, 99], [96, 99]));
    const fed = supply(simulation, [90, 100, 'coal'], [98, 90, 'stone']);
    ticks(fed, 400);
    const before = storedAt(fed, 105, 100).length;
    ticks(fed, 400);
    const arrived = storedAt(fed, 105, 100).slice(before);
    const stone = arrived.filter((item) => item === 'stone').length;
    expect(arrived.length).toBeGreaterThanOrEqual(99);
    expect(Math.abs(stone - arrived.length / 2)).toBeLessThanOrEqual(2);
  });

  test('works in a row and feeds the Core directly', () => {
    const simulation = sandbox();
    build(simulation, one('storage', 108, 117), ...line([110, 117], [115, 117]));
    build(
      simulation,
      one('splitter', 116, 117),
      one('splitter', 117, 117),
      one('junction', 118, 117),
    );
    const fed = supply(simulation, [108, 117, 'coal']);
    ticks(fed, 200);
    const before = coreOf(fed).stock.coal ?? 0;
    ticks(fed, 400);
    expect((coreOf(fed).stock.coal ?? 0) - before).toBeGreaterThanOrEqual(99);
  });
});

describe('junction', () => {
  test('two full lines cross without mixing or slowing down', () => {
    const simulation = sandbox();
    build(simulation, one('storage', 90, 100), ...line([92, 100], [99, 100]));
    build(simulation, ...line([101, 100], [104, 100]), one('storage', 105, 100));
    // The storage's output, at rotation 1, is in its eastern column.
    build(simulation, one('storage', 99, 90, 1), ...line([100, 92], [100, 99]));
    build(simulation, one('junction', 100, 100), ...line([100, 101], [100, 104]));
    build(simulation, one('storage', 99, 105, 1));
    const fed = supply(simulation, [90, 100, 'coal'], [99, 90, 'stone']);
    ticks(fed, 300);
    const [east, southward] = [storedAt(fed, 105, 100).length, storedAt(fed, 99, 105).length];
    ticks(fed, 400);
    expect(new Set(storedAt(fed, 105, 100))).toEqual(new Set(['coal']));
    expect(new Set(storedAt(fed, 99, 105))).toEqual(new Set(['stone']));
    expect(storedAt(fed, 105, 100).length - east).toBeGreaterThanOrEqual(99);
    expect(storedAt(fed, 99, 105).length - southward).toBeGreaterThanOrEqual(99);
  });

  test('a line may cross itself, and one blocked path does not stop the other', () => {
    const simulation = sandbox();
    // East through the junction, round, and back through it from the south, to a dead end.
    build(simulation, one('storage', 90, 100), ...line([92, 100], [99, 100]));
    build(simulation, one('junction', 100, 100));
    build(simulation, ...line([101, 100], [103, 103]).slice(0, -1));
    build(simulation, ...line([103, 103], [100, 103]).slice(0, -1));
    build(simulation, ...line([100, 103], [100, 101]), ...line([100, 99], [100, 97]));
    const fed = supply(simulation, [90, 100, 'coal']);
    ticks(fed, 600);
    expect(beltItems(fed, 100, 97)[0]).toMatchObject({ item: 'coal', pos: 256 });
    ticks(fed, 600);
    // Everything is full now, and stays so without losing anything.
    expect(beltItems(fed, 99, 100)).toHaveLength(5);
    expect(at(fed, 100, 100)).toMatchObject({ lanes: [{ item: 'coal' }, { item: 'coal' }] });
    build(fed, ...line([100, 96], [100, 90]));
    ticks(fed, 100);
    expect(beltItems(fed, 100, 92).length).toBeGreaterThan(0);
  });
});

test('accounts balance in a tangle of splitters, junctions and storage', () => {
  const simulation = sandbox();
  build(simulation, one('extractor', 130, 107, 1), ...line([131, 109], [131, 111]));
  build(
    simulation,
    one('splitter', 131, 112, 1),
    one('junction', 131, 113),
    one('junction', 130, 112),
  );
  build(simulation, one('storage', 128, 112, 2), one('splitter', 132, 112, 0));
  build(simulation, ...line([131, 114], [135, 114]), ...line([133, 112], [136, 112]));
  for (let i = 0; i < 20; i++) {
    ticks(simulation, 97);
    expectAccountsToBalance(simulation, PLENTY);
  }
});
