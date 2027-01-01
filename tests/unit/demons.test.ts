import { describe, expect, test } from 'vitest';
import { BUILDINGS } from '../../src/data/buildings';
import { PARTS_PER_TILE } from '../../src/data/corruption';
import type { Placement } from '../../src/shared/building';
import type { ItemCounts } from '../../src/shared/items';
import { Simulation } from '../../src/simulation/simulation';
import { generateWorld } from '../../src/world/generateWorld';
import {
  at,
  build,
  coreOf,
  editState,
  expectAccountsToBalance,
  hash,
  line,
  machine,
  machineAt,
  PLENTY,
  run,
  sandbox,
  ticks,
} from './factory';

const one = (type: Placement['type'], x: number, y: number): Placement => ({
  type,
  x,
  y,
  rotation: 0,
});

interface Setup {
  essence?: number;
  technologies?: string[];
  /** In tiles, around the Demon Forge. */
  corruption?: number;
  more?: Placement[];
}

/** A Demon Forge at 100, 100 with ore for a while. Its middle is the corner 103, 103. */
function forge({ essence = 2, technologies = [], corruption = 0, more = [] }: Setup = {}) {
  const simulation = sandbox();
  build(simulation, machine('demon_forge', 100, 100, 0), ...more);
  return editState(simulation, (state) => {
    state.technologies = technologies as typeof state.technologies;
    if (corruption)
      state.planets.home.corruption = [{ x: 206, y: 206, reach: corruption * PARTS_PER_TILE }];
    for (const b of state.planets.home.buildings) {
      if (b.type === 'demon_forge') {
        // Far more than its buffers hold, so that it never waits.
        Object.assign(b, {
          recipeId: 'smelt_steel_from_ore',
          input: { iron_ore: 30_000, coal: 10_000 },
        });
        b.feed = { items: essence ? { refined_essence: essence } : {}, left: 0 };
      }
      if (b.type === 'furnace')
        Object.assign(b, { recipeId: 'smelt_iron_plate', input: { iron_ore: 2 } });
      if (b.type === 'infernal_generator') b.fuel = { refined_essence: 2 };
    }
  });
}
const START: ItemCounts = {
  ...PLENTY,
  iron_ore: 1_030_000,
  coal: 1_010_000,
  refined_essence: 1_000_002,
};

/** Runs it while someone takes the steel away. Returns how much that was. */
function empty(simulation: Simulation, count: number): [Simulation, number] {
  let steel = 0;
  let current = simulation;
  for (let i = 0; i < count; i += 16) {
    ticks(current, Math.min(16, count - i));
    current = editState(current, (state) => {
      for (const b of state.planets.home.buildings)
        if (b.type === 'demon_forge') {
          steel += b.output.steel ?? 0;
          b.output = {};
        }
    });
  }
  return [current, steel];
}
const reachOf = (simulation: Simulation) => simulation.state.planets.home.corruption[0]?.reach ?? 0;

describe('a Demon Engine', () => {
  test('works without power, for as long as what it eats lasts', () => {
    const [simulation] = empty(forge({ essence: 1 }), 400);
    // 120 ticks, and a craft takes 20.
    const { feed, progress } = machineAt(simulation, 100, 100);
    expect(feed).toMatchObject({ items: { refined_essence: 0 }, left: 0 });
    expect(simulation.state.statistics.consumed.refined_essence).toBe(1);
    expect(simulation.state.statistics.crafted.steel).toBe(6);
    expect(simulation.state.statistics.consumed).toMatchObject({ iron_ore: 18, coal: 6 });
    expect(progress).toBe(0);
    expect(simulation.inspect(at(simulation, 100, 100).id)).toMatchObject({ status: 'starving' });
  });

  test('eats only while it works', () => {
    const simulation = editState(forge(), (state) => {
      for (const b of state.planets.home.buildings) if (b.type === 'demon_forge') b.input = {};
    });
    ticks(simulation, 500);
    expect(machineAt(simulation, 100, 100).feed).toEqual({
      items: { refined_essence: 2 },
      left: 0,
    });
  });

  test('gets 50% more work out of each piece with Rationing', () => {
    const [simulation] = empty(forge({ essence: 1, technologies: ['rationing'] }), 400);
    expect(simulation.state.statistics.crafted.steel).toBe(9);
    // Long Vigil is for generators.
    const [vigil] = empty(forge({ essence: 1, technologies: ['long_vigil'] }), 400);
    expect(vigil.state.statistics.crafted.steel).toBe(6);
  });

  test('cannot be switched off', () => {
    const simulation = forge();
    const { id } = at(simulation, 100, 100);
    expect(run(simulation, { type: 'set_enabled', id, enabled: false })).toEqual({
      ok: false,
      reason: 'not_switchable',
    });
  });

  test('is fed by conveyor, and gives back what it has not eaten', () => {
    const simulation = editState(
      (() => {
        const fresh = sandbox();
        build(fresh, machine('demon_forge', 100, 100, 0), ...line([95, 105], [99, 105]));
        return fresh;
      })(),
      (state) => {
        for (const b of state.planets.home.buildings)
          if (b.type === 'conveyor')
            b.items = [{ item: 'refined_essence' as const, pos: 0, from: 0 as const }];
      },
    );
    ticks(simulation, 200);
    // Two in store, the others wait.
    expect(machineAt(simulation, 100, 100).feed?.items).toEqual({ refined_essence: 2 });
    expect(machineAt(simulation, 100, 100).recipeId).toBeNull();
    const before = coreOf(simulation).stock.refined_essence ?? 0;
    run(simulation, { type: 'remove_building', id: at(simulation, 100, 100).id });
    expect(coreOf(simulation).stock.refined_essence).toBe(before + 2);
  });

  test('loses nothing on the way', () => {
    const simulation = forge();
    for (const count of [1, 15, 60, 300]) {
      ticks(simulation, count);
      expectAccountsToBalance(simulation, START);
    }
  });
});

describe('the Maw', () => {
  const on = (simulation: Simulation, item: 'iron_ore' | 'crystal' | 'soul_essence') => {
    const { startDeposits, distantDeposits } = simulation.world;
    const site = item === 'iron_ore' ? startDeposits.iron_ore : distantDeposits[item][0];
    if (!site) throw new Error('No deposit');
    return machine('maw', site.x - 2, site.y - 2, 0);
  };

  test('fits on every deposit that a map is sure to have', () => {
    for (let seed = 0; seed < 40; seed++) {
      const { startDeposits, distantDeposits, depositAt } = generateWorld(seed);
      const sites = [
        ...Object.entries(startDeposits),
        ...Object.entries(distantDeposits).flatMap(([item, places]) =>
          places.map((place) => [item, place] as const),
        ),
      ];
      for (const [item, { x, y }] of sites)
        for (let i = 0; i < 25; i++)
          expect(depositAt(x - 2 + (i % 5), y - 2 + Math.floor(i / 5))).toBe(item);
    }
  });

  test.each([
    ['iron_ore', 150],
    ['crystal', 100],
    ['soul_essence', 100],
  ] as const)('mines %s at %i per minute, and a quarter more on corrupted ground', (item, rate) => {
    const perMinute = (reach: number) => {
      const fresh = sandbox();
      const maw = on(fresh, item);
      build(fresh, maw);
      const simulation = editState(fresh, (state) => {
        if (reach)
          state.planets.home.corruption = [
            { x: 2 * maw.x + 5, y: 2 * maw.y + 5, reach: reach * PARTS_PER_TILE },
          ];
        for (const b of state.planets.home.buildings)
          if (b.type === 'maw') b.feed = { items: { refined_essence: 1 }, left: 0 };
      });
      simulation.tick();
      let used = 0;
      for (; !machineAt(simulation, maw.x, maw.y).output[item]; used++) simulation.tick();
      return ((machineAt(simulation, maw.x, maw.y).output[item] ?? 0) * 1200) / used;
    };
    expect(perMinute(0)).toBe(rate);
    // One tile of its corner is still clean.
    expect(perMinute(2.5)).toBe(rate);
    expect(perMinute(8)).toBe(rate * 1.25);
  });
});

describe('corruption', () => {
  test('spreads by a tile in 15 seconds while a Demon Engine works, up to 16', () => {
    let [simulation] = empty(forge({ essence: 100 }), 304);
    expect(reachOf(simulation)).toBeGreaterThan(PARTS_PER_TILE * 0.99);
    expect(reachOf(simulation)).toBeLessThan(PARTS_PER_TILE * 1.05);
    [simulation] = empty(forge({ essence: 100, corruption: 15.9 }), 400);
    expect(reachOf(simulation)).toBe(16 * PARTS_PER_TILE);
  });

  test('recedes when the Demon Engine starves, at half that speed, until it is gone', () => {
    const simulation = forge({ essence: 0, corruption: 2 });
    ticks(simulation, 600);
    expect(reachOf(simulation)).toBe(PARTS_PER_TILE);
    ticks(simulation, 600);
    expect(simulation.state.planets.home.corruption).toEqual([]);
  });

  test('stays as it is while the Demon Engine only waits', () => {
    const simulation = editState(forge({ corruption: 5 }), (state) => {
      for (const b of state.planets.home.buildings) if (b.type === 'demon_forge') b.input = {};
    });
    ticks(simulation, 300);
    expect(reachOf(simulation)).toBe(5 * PARTS_PER_TILE);
  });

  test('outlives the Demon Engine, so that building it anew cleans nothing', () => {
    const simulation = forge({ corruption: 5 });
    run(simulation, { type: 'remove_building', id: at(simulation, 100, 100).id });
    ticks(simulation, 600);
    expect(reachOf(simulation)).toBe(4 * PARTS_PER_TILE);
    build(simulation, machine('demon_forge', 100, 100, 0));
    expect(simulation.state.planets.home.corruption).toHaveLength(1);
  });

  test('covers a disc around the middle', () => {
    const simulation = forge({ corruption: 4 });
    expect(simulation.ground.isCorrupted(103, 103)).toBe(true);
    expect(simulation.ground.isCorrupted(106, 103)).toBe(true);
    expect(simulation.ground.isCorrupted(107, 103)).toBe(false);
    expect(simulation.ground.isCorrupted(99, 102)).toBe(true);
    expect(simulation.ground.isCorrupted(98, 102)).toBe(false);
    expect(simulation.ground.isCorrupted(106, 106)).toBe(false);
  });

  test('lists each of its tiles once, also where it overlaps', () => {
    const simulation = editState(forge({ corruption: 4 }), (state) => {
      state.planets.home.corruption.push({ x: 212, y: 206, reach: 4 * PARTS_PER_TILE });
    });
    const tiles = simulation.ground.tiles();
    expect(new Set(tiles.map(({ x, y }) => `${x},${y}`)).size).toBe(tiles.length);
    let count = 0;
    for (let x = 90; x < 120; x++)
      for (let y = 90; y < 120; y++) count += simulation.ground.isCorrupted(x, y) ? 1 : 0;
    expect(tiles).toHaveLength(count);
  });

  test('makes ordinary machines half as fast again, once all of their ground is corrupted', () => {
    // The corner of the second one that is furthest away is still clean.
    const more = [
      machine('furnace', 107, 100),
      machine('furnace', 109, 105),
      machine('furnace', 125, 100),
    ];
    const simulation = forge({ essence: 0, corruption: 8, more });
    ticks(simulation, 11);
    const seen = [107, 109, 125].map((x) => {
      const furnace = machineAt(simulation, x, x === 109 ? 105 : 100);
      const { kind, ...rest } = simulation.inspect(furnace.id) ?? {};
      return [kind, furnace.progress, 'corrupted' in rest && rest.corrupted];
    });
    expect(seen).toEqual([
      ['machine', 15_000, 'all'],
      ['machine', 10_000, 'part'],
      ['machine', 10_000, 'none'],
    ]);
  });

  test('makes nothing out of nothing: what goes in faster comes out faster', () => {
    const simulation = forge({ corruption: 12, more: [machine('furnace', 107, 100)] });
    ticks(simulation, 300);
    expect(simulation.state.statistics.crafted.iron_plate).toBe(2);
    expectAccountsToBalance(simulation, { ...START, iron_ore: 1_030_002 });
  });

  test('spreads 20 tiles with Broken Seals, and falls back where nothing explains it', () => {
    const technologies = ['containment_order'];
    const [simulation] = empty(forge({ essence: 100, corruption: 19.9, technologies }), 400);
    expect(reachOf(simulation)).toBe(20 * PARTS_PER_TILE);
    const [wide] = empty(forge({ essence: 100, corruption: 17 }), 640);
    expect(reachOf(wide)).toBe(16 * PARTS_PER_TILE);
  });

  test('is saved: a game goes on in the same way while it spreads', () => {
    const [simulation] = empty(forge({ essence: 40, corruption: 3 }), 100);
    const copy = new Simulation(
      JSON.parse(JSON.stringify(simulation.state)) as typeof simulation.state,
    );
    ticks(simulation, 500);
    ticks(copy, 500);
    expect(hash(copy)).toBe(hash(simulation));
  });
});

describe('a Blight Beacon', () => {
  const MIDDLE = { x: 226, y: 210 };
  const power = [
    one('infernal_generator', 112, 108),
    one('infernal_pole', 111, 107),
    // 112 and 113 in both directions.
    one('ward', 112, 104),
    machine('furnace', 107, 100),
  ];
  /** With its corruption already at so many tiles. */
  const beacon = (tiles: number, technologies: string[] = [], energy?: number) =>
    editState(forge({ essence: 0, more: power, technologies }), (state) => {
      if (tiles)
        state.planets.home.corruption = [{ ...MIDDLE, reach: Math.round(tiles * PARTS_PER_TILE) }];
      for (const b of state.planets.home.buildings)
        if (b.type === 'infernal_generator' && energy !== undefined)
          Object.assign(b, { fuel: {}, energy });
    });

  test('spreads corruption by a tile in 15 seconds, up to 12 from its middle', () => {
    const simulation = beacon(0);
    ticks(simulation, 300);
    expect(simulation.state.planets.home.corruption).toEqual([
      { ...MIDDLE, reach: PARTS_PER_TILE },
    ]);
    const wide = beacon(11.9);
    ticks(wide, 200);
    expect(reachOf(wide)).toBe(12 * PARTS_PER_TILE);
    expect(wide.ground.percentFor(at(wide, 107, 100))).toBe(150);
  });

  test('spreads it 15 tiles with Broken Seals', () => {
    const simulation = beacon(14.9, ['containment_order']);
    ticks(simulation, 200);
    expect(reachOf(simulation)).toBe(15 * PARTS_PER_TILE);
  });

  test('draws infernal power all the time, and without it the corruption recedes', () => {
    const simulation = beacon(12);
    ticks(simulation, 1);
    expect(simulation.power.infernal).toEqual({ demandKW: 300, supplyKW: 3600, shortage: false });
    const { id } = at(simulation, 112, 104);
    expect(simulation.inspect(id)).toMatchObject({ kind: 'ward', spreads: true });
    const dark = beacon(12, [], 0);
    ticks(dark, 600);
    expect(reachOf(dark)).toBe(11 * PARTS_PER_TILE);
    expect(dark.inspect(id)).toMatchObject({ kind: 'ward', spreads: false });
    // Far enough, it slows down again what it made faster.
    ticks(dark, 600 * 6);
    expect(dark.ground.percentFor(at(dark, 107, 100))).toBe(100);
  });

  test('works even with little power, so that a small shortage does not flicker', () => {
    // Half of what it asks for in a tick.
    const simulation = beacon(5, [], 7500);
    ticks(simulation, 1);
    expect(reachOf(simulation)).toBeGreaterThan(5 * PARTS_PER_TILE);
  });

  test('leaves its corruption behind when it is demolished, which then recedes', () => {
    const simulation = beacon(2);
    run(simulation, { type: 'remove_building', id: at(simulation, 112, 104).id });
    ticks(simulation, 600);
    expect(reachOf(simulation)).toBe(PARTS_PER_TILE);
    ticks(simulation, 600);
    expect(simulation.state.planets.home.corruption).toEqual([]);
  });
});

test('Demon Engines are paid with what stages before them make', () => {
  expect(BUILDINGS.maw.cost).toEqual({ steel: 100, fettered_core: 20 });
  expect(BUILDINGS.demon_forge.cost).toEqual({ steel: 150, fettered_core: 30 });
});
