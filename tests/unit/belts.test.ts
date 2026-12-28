import { describe, expect, test } from 'vitest';
import type { Placement } from '../../src/shared/building';
import { Simulation } from '../../src/simulation/simulation';
import {
  sandbox,
  FED_UP,
  beltItems,
  build,
  editState,
  engineOf,
  fill,
  line,
  run,
  ticks,
} from './factory';

/** Conveyors packed with plates, and an Engine past its last stage, which accepts any number. */
function packed(...lines: Placement[][]) {
  const simulation = sandbox();
  for (const placements of lines) build(simulation, ...placements);
  return editState(simulation, (state) => {
    for (const building of state.planets.home.buildings)
      if (building.type === 'engine') building.stage = FED_UP;
    for (const placements of lines) fill(state, placements, 'iron_plate');
  });
}

const count = (simulation: Simulation, tiles: Placement[]) =>
  tiles.reduce((sum, { x, y }) => sum + beltItems(simulation, x, y).length, 0);

const delivered = (simulation: Simulation) => engineOf(simulation).totals.iron_plate ?? 0;

describe('movement', () => {
  test('an item travels 16 per tick and changes tiles without a pause', () => {
    const simulation = sandbox();
    const belt = line([100, 100], [102, 100]);
    build(simulation, ...belt);
    const moving = editState(simulation, (state) => {
      for (const b of state.planets.home.buildings)
        if (b.type === 'conveyor' && b.x === 100) b.items = [{ item: 'iron_ore', pos: 0, from: 0 }];
    });
    ticks(moving, 15);
    expect(beltItems(moving, 100, 100)).toMatchObject([{ pos: 240 }]);
    ticks(moving, 1);
    expect(beltItems(moving, 100, 100)).toEqual([]);
    expect(beltItems(moving, 101, 100)).toMatchObject([{ pos: 0 }]);
    ticks(moving, 32);
    expect(beltItems(moving, 102, 100)).toMatchObject([{ pos: 256 }]);
    ticks(moving, 50);
    expect(beltItems(moving, 102, 100)).toMatchObject([{ pos: 256 }]);
  });

  test('a long line with corners delivers 300 items per minute', () => {
    const belt = [
      ...line([100, 100], [100, 140]).slice(0, -1),
      ...line([100, 140], [128, 140]).slice(0, -1),
      ...line([128, 140], [128, 132]),
    ];
    const simulation = packed(belt);
    expect(belt.length).toBeGreaterThan(70);
    ticks(simulation, 100);
    const before = delivered(simulation);
    ticks(simulation, 600);
    expect(delivered(simulation) - before).toBe(150);
  });

  test('conveyors that face each other pass nothing', () => {
    const simulation = sandbox();
    const [west, east] = [line([100, 100], [101, 100]), line([103, 100], [102, 100])];
    build(simulation, ...west, ...east);
    const facing = editState(simulation, (state) => fill(state, west, 'iron_ore'));
    ticks(facing, 200);
    expect(count(facing, east)).toBe(0);
    expect(count(facing, west)).toBe(8);
  });
});

describe('backpressure', () => {
  test('a blocked line keeps its items spaced and loses none, then flows again', () => {
    const belt = line([100, 100], [109, 100]);
    const simulation = sandbox();
    build(simulation, ...belt);
    const blocked = editState(simulation, (state) => fill(state, belt.slice(0, 5), 'iron_ore'));
    ticks(blocked, 500);
    expect(count(blocked, belt)).toBe(20);
    const positions = belt
      .flatMap(({ x, y }, i) => beltItems(blocked, x, y).map(({ pos }) => i * 256 + pos))
      .sort((a, b) => a - b);
    positions.slice(1).forEach((pos, i) => expect(pos - (positions[i] ?? 0)).toBe(64));
    expect(positions.at(-1)).toBe(2560);

    const more = line([110, 100], [119, 100]);
    build(blocked, ...more);
    ticks(blocked, 500);
    expect(count(blocked, more)).toBe(20);
    expect(count(blocked, belt)).toBe(0);
  });
});

describe('merging', () => {
  test.each([
    [
      'rear and one side',
      [
        [128, 100, 128, 121],
        [100, 121, 127, 121],
      ],
    ],
    [
      'both sides',
      [
        [100, 121, 127, 121],
        [156, 121, 129, 121],
      ],
    ],
    [
      'rear and both sides',
      [
        [128, 100, 128, 121],
        [100, 121, 127, 121],
        [156, 121, 129, 121],
      ],
    ],
  ] as const)('%s share a full conveyor evenly', (_name, inputs) => {
    const trunk = line([128, 121], [128, 123]);
    const feeds = inputs.map(([x1, y1, x2, y2]) =>
      line([x1, y1], [x2, y2]).filter(({ x, y }) => !(x === 128 && y === 121)),
    );
    // Extractors would be in the way on the iron, conveyors are not.
    const simulation = packed(trunk, ...feeds);
    ticks(simulation, 60);
    const before = feeds.map((feed) => count(simulation, feed));
    const deliveredBefore = delivered(simulation);
    ticks(simulation, 240);
    const taken = feeds.map((feed, i) => (before[i] ?? 0) - count(simulation, feed));
    expect(delivered(simulation) - deliveredBefore).toBe(60);
    for (const n of taken) expect(Math.abs(n - 60 / feeds.length)).toBeLessThanOrEqual(1);
  });

  test('a lone side input gets the full rate', () => {
    const trunk = line([128, 121], [128, 123]);
    const feed = line([90, 121], [127, 121]);
    const simulation = packed(trunk, feed);
    ticks(simulation, 60);
    const before = delivered(simulation);
    ticks(simulation, 240);
    expect(delivered(simulation) - before).toBe(60);
  });
});

describe('loops', () => {
  const ring = [
    ...line([100, 100], [103, 100]).slice(0, -1),
    ...line([103, 100], [103, 103]).slice(0, -1),
    ...line([103, 103], [100, 103]).slice(0, -1),
    ...line([100, 103], [100, 100]).slice(0, -1),
  ];

  test('items keep going round and none are lost', () => {
    const simulation = sandbox();
    build(simulation, ...ring);
    const loop = editState(simulation, (state) => fill(state, ring.slice(0, 6), 'iron_ore'));
    ticks(loop, 1000);
    expect(count(loop, ring)).toBe(24);
    const before = JSON.stringify(loop.state.planets.home.buildings);
    ticks(loop, 1);
    expect(JSON.stringify(loop.state.planets.home.buildings)).not.toBe(before);
  });

  test('a very long line does not overflow the stack', () => {
    const rows = Array.from({ length: 20 }, (_, i) => 200 + i * 2);
    const simulation = sandbox();
    let placed = 0;
    for (const y of rows)
      for (const placement of line([2, y], [250, y]))
        if (run(simulation, { type: 'place_buildings', placements: [placement] }).ok) placed++;
    expect(placed).toBeGreaterThan(3000);
    expect(() => ticks(simulation, 5)).not.toThrow();
  });
});

describe('changing conveyors', () => {
  test('turning one keeps its items', () => {
    const simulation = sandbox();
    const belt = line([100, 100], [100, 100]);
    build(simulation, ...belt);
    const loaded = editState(simulation, (state) => fill(state, belt, 'iron_ore'));
    build(loaded, { type: 'conveyor', x: 100, y: 100, rotation: 1 });
    expect(beltItems(loaded, 100, 100)).toHaveLength(4);
  });
});
