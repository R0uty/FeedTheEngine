import { describe, expect, test } from 'vitest';
import { BUILDINGS, STARTING_STOCK } from '../../src/data/buildings';
import { BUILDABLE_TYPES, type Placement, type Rotation } from '../../src/shared/building';
import { ITEM_IDS, type ItemCounts } from '../../src/shared/items';
import { Simulation } from '../../src/simulation/simulation';
import { hash as roll } from '../../src/world/noise';
import {
  at,
  build,
  coreOf,
  editState,
  expectAccountsToBalance,
  fill,
  line,
  machine,
  openGame,
  run,
  sandbox,
  SEED,
  ticks,
} from './factory';

const place = (simulation: Simulation, ...placements: Placement[]) =>
  run(simulation, { type: 'place_buildings', placements });
const remove = (simulation: Simulation, x: number, y: number) =>
  run(simulation, { type: 'remove_building', id: at(simulation, x, y).id });

describe('the Core', () => {
  test('stands near the Engine with the starting stock and cannot be demolished', () => {
    const simulation = new Simulation(SEED);
    expect(coreOf(simulation)).toMatchObject({ id: 2, x: 119, y: 116 });
    expect(coreOf(simulation).stock).toEqual({ iron_plate: 100, stone: 50 });
    expect(remove(simulation, 122, 119)).toEqual({ ok: false, reason: 'not_removable' });
  });

  test('takes any item from conveyors on every side', () => {
    const lines = [
      line([119, 112], [119, 115]),
      line([126, 119], [123, 119]),
      line([122, 123], [122, 120]),
      line([115, 116], [118, 116]),
    ];
    const simulation = sandbox();
    for (const belt of lines) build(simulation, ...belt);
    const fed = editState(simulation, (state) =>
      lines.forEach((belt, i) => fill(state, belt, ITEM_IDS[i + 1] ?? 'coal')),
    );
    const before = structuredClone(coreOf(fed).stock);
    ticks(fed, 200);
    lines.forEach((_, i) => {
      const item = ITEM_IDS[i + 1] ?? 'coal';
      expect(coreOf(fed).stock[item]).toBe((before[item] ?? 0) + 16);
    });
  });
});

describe('construction', () => {
  test('spends items, and demolishing gives all of them back', () => {
    const simulation = openGame(SEED);
    build(simulation, machine('extractor', 130, 107));
    expect(coreOf(simulation).stock).toEqual({ iron_plate: 90, stone: 45 });
    build(simulation, ...line([100, 100], [109, 100]));
    expect(coreOf(simulation).stock.iron_plate).toBe(80);
    remove(simulation, 130, 107);
    for (let x = 100; x < 110; x++) remove(simulation, x, 100);
    expect(coreOf(simulation).stock).toEqual({ iron_plate: 100, stone: 50 });
  });

  test('is refused as a whole when the Core cannot pay for all of it', () => {
    const simulation = openGame(SEED);
    const belt = line([10, 100], [110, 100]);
    expect(belt).toHaveLength(101);
    expect(simulation.checkPlacements(belt)).toMatchObject({ reason: 'cannot_afford' });
    expect(place(simulation, ...belt)).toMatchObject({ ok: false, reason: 'cannot_afford' });
    expect(coreOf(simulation).stock.iron_plate).toBe(100);
    expect(place(simulation, ...belt.slice(1))).toEqual({ ok: true });
    expect(coreOf(simulation).stock.iron_plate).toBe(0);
    // Turning costs nothing.
    expect(place(simulation, { type: 'conveyor', x: 50, y: 100, rotation: 1 })).toEqual({
      ok: true,
    });
  });

  test('demolishing returns contents, also those of an unfinished craft', () => {
    const simulation = sandbox();
    build(simulation, machine('furnace', 100, 100));
    const loaded = editState(simulation, (state) => {
      for (const b of state.planets.home.buildings)
        if (b.type === 'furnace')
          Object.assign(b, {
            recipeId: 'smelt_iron_plate',
            crafting: true,
            input: { iron_ore: 2 },
            output: { iron_plate: 1 },
          });
    });
    const before = structuredClone(coreOf(loaded).stock);
    remove(loaded, 100, 100);
    expect(coreOf(loaded).stock.iron_ore).toBe((before.iron_ore ?? 0) + 3);
    expect(coreOf(loaded).stock.iron_plate).toBe((before.iron_plate ?? 0) + 1);
  });

  test('replacing a conveyor by a junction pays the difference and returns its items', () => {
    const simulation = sandbox(1, STARTING_STOCK);
    const belt = line([100, 100], [102, 100]);
    build(simulation, ...belt);
    const loaded = editState(simulation, (state) => fill(state, belt, 'coal'));
    expect(place(loaded, { type: 'junction', x: 101, y: 100, rotation: 0 })).toEqual({ ok: true });
    expect(at(loaded, 101, 100).type).toBe('junction');
    expect(coreOf(loaded).stock).toEqual({ iron_plate: 100 - 2 - 5, stone: 50, coal: 4 });
    expect(place(loaded, machine('furnace', 101, 100))).toMatchObject({ reason: 'occupied' });
  });
});

describe('no dead end', () => {
  const worth = (simulation: Simulation): ItemCounts => {
    const total: ItemCounts = { ...coreOf(simulation).stock };
    for (const { type } of simulation.state.planets.home.buildings)
      for (const item of ITEM_IDS)
        total[item] = (total[item] ?? 0) + (BUILDINGS[type].cost[item] ?? 0);
    return total;
  };

  test.each([1, 2, 3, 4, 5])('stock plus standing buildings never falls (run %i)', (game) => {
    // With everything open and enough for the dearest buildings, now and then on Crystal or graves.
    const stock = Object.fromEntries(ITEM_IDS.map((item) => [item, 150]));
    const simulation = sandbox(undefined, stock);
    const [site] = simulation.world.distantDeposits[game > 4 ? 'soul_essence' : 'crystal'];
    const [west, north] = game > 2 && site ? [site.x - 8, site.y - 8] : [112, 100];
    const range = game > 2 ? 16 : 26;
    const built = new Set<string>();
    let done = 0;
    let least = worth(simulation);
    for (let step = 0; step < 600; step++) {
      const pick = (salt: number, range: number) => roll(game, step, salt) % range;
      const [x, y] = [west + pick(1, range), north + pick(2, range)];
      const rotation = pick(3, 4) as Rotation;
      const type =
        game > 2 && pick(8, 4) === 0
          ? 'deep_extractor'
          : (BUILDABLE_TYPES[pick(4, BUILDABLE_TYPES.length)] ?? 'conveyor');
      const standing = simulation.buildingAt(x, y);
      const result =
        standing && pick(5, 3) === 0
          ? run(simulation, { type: 'remove_building', id: standing.id })
          : place(
              simulation,
              ...(type === 'conveyor'
                ? line([x, y], [x + pick(6, 6), y])
                : [{ type, x, y, rotation }]),
            );
      if (result.ok) done++;
      for (const { type: standingType } of simulation.state.planets.home.buildings)
        built.add(standingType);
      ticks(simulation, pick(7, 20));
      const now = worth(simulation);
      for (const item of ITEM_IDS) {
        expect(now[item] ?? 0, item).toBeGreaterThanOrEqual(least[item] ?? 0);
        expect(coreOf(simulation).stock[item] ?? 0).toBeGreaterThanOrEqual(0);
      }
      least = now;
      expectAccountsToBalance(simulation, stock);
    }
    expect(done).toBeGreaterThan(40);
    expect(built.size).toBeGreaterThan(8);
    if (game > 2) expect(built).toContain('deep_extractor');
  });

  test('the starting stock pays for a line that brings iron plates back', () => {
    const simulation = new Simulation(SEED);
    build(simulation, machine('extractor', 128, 109), machine('furnace', 128, 113));
    build(
      simulation,
      ...line([129, 111], [129, 112]),
      ...line([129, 115], [122, 115]).slice(0, -1),
    );
    build(simulation, { type: 'conveyor', x: 122, y: 115, rotation: 1 });
    const after = coreOf(simulation).stock.iron_plate ?? 0;
    ticks(simulation, 1500);
    expect(coreOf(simulation).stock.iron_plate).toBeGreaterThan(after + 20);
  });

  test.each([1, 2, 3, 4, 5, 6, 7, 8])('seed %i has iron within reach of the Core', (seed) => {
    const { coreSite, startDeposits } = new Simulation(seed).world;
    const iron = startDeposits.iron_ore;
    if (!iron) throw new Error('No iron ore');
    const distance = Math.abs(coreSite.x + 2 - iron.x) + Math.abs(coreSite.y + 2 - iron.y);
    // An extractor and a furnace cost 10 of the 100 plates; each conveyor one more.
    expect(distance).toBeLessThan(60);
  });
});
