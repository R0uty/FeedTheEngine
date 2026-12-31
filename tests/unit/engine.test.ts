import { describe, expect, test } from 'vitest';
import { ENGINE_STAGES } from '../../src/data/engine';
import { Simulation } from '../../src/simulation/simulation';
import { parseSave, serializeSave } from '../../src/saves/saveGame';
import {
  sandbox,
  PLENTY,
  expectAccountsToBalance,
  beltItems,
  build,
  buildFoundry,
  editState,
  engineOf,
  fill,
  hash,
  line,
  machine,
  run,
  ticks,
} from './factory';

describe('the Engine', () => {
  test('stands in the centre of a new map and cannot be demolished or built over', () => {
    const simulation = sandbox(0);
    const engine = engineOf(simulation);
    expect(engine).toMatchObject({ id: 1, x: 124, y: 124, stage: 0 });
    expect(simulation.buildingAt(131, 131)?.id).toBe(1);
    expect(run(simulation, { type: 'remove_building', id: 1 })).toEqual({
      ok: false,
      reason: 'not_removable',
    });
    const placements = line([131, 131], [131, 131]);
    expect(run(simulation, { type: 'place_buildings', placements })).toMatchObject({
      reason: 'occupied',
    });
  });

  test('refuses what the stage does not need', () => {
    const simulation = sandbox(0);
    const belt = line([128, 120], [128, 123]);
    build(simulation, ...belt);
    const ore = editState(simulation, (state) => fill(state, belt, 'iron_ore'));
    ticks(ore, 200);
    expect(engineOf(ore).totals).toEqual({});
    expect(beltItems(ore, 128, 123)[0]).toMatchObject({ pos: 256 });
  });

  test.each([
    ['north', [128, 120], [128, 123]],
    ['south', [128, 135], [128, 132]],
    ['west', [120, 131], [123, 131]],
    ['east', [135, 124], [132, 124]],
  ] as const)('accepts plates from the %s', (_side, from, to) => {
    const simulation = sandbox(0);
    const belt = line(from, to);
    build(simulation, ...belt);
    const fed = editState(simulation, (state) => fill(state, belt, 'iron_plate'));
    ticks(fed, 200);
    expect(engineOf(fed)).toMatchObject({
      delivered: { iron_plate: 16 },
      totals: { iron_plate: 16 },
    });
  });

  test('a working foundry completes stage 1 and keeps feeding afterwards', () => {
    const simulation = sandbox(0);
    buildFoundry(simulation);
    const needed = ENGINE_STAGES[0]?.demand.iron_plate ?? 0;
    expect(needed).toBe(100);
    let ticksUsed = 0;
    while (engineOf(simulation).stage === 0 && ticksUsed < 10_000) {
      simulation.tick();
      ticksUsed++;
    }
    // Two columns make 60 plates per minute, so 100 take 2000 ticks after the first arrives.
    expect(ticksUsed).toBeGreaterThan(2000);
    expect(ticksUsed).toBeLessThan(2500);
    expect(engineOf(simulation)).toMatchObject({
      stage: 1,
      delivered: {},
      totals: { iron_plate: 100 },
    });
    ticks(simulation, 1200);
    expect(engineOf(simulation).totals.iron_plate).toBe(160);
  });
});

/** Builds, runs, rebuilds and demolishes at fixed ticks. */
const script: Record<number, (simulation: Simulation) => void> = {
  10: buildFoundry,
  700: (simulation) => {
    // Remove a furnace in mid-craft, a loaded conveyor and an extractor.
    for (const [x, y] of [
      [128, 113],
      [131, 118],
      [130, 109],
    ] as const)
      run(simulation, { type: 'remove_building', id: simulation.buildingAt(x, y)?.id ?? 0 });
  },
  900: (simulation) => {
    build(
      simulation,
      machine('furnace', 128, 113),
      ...line([131, 118], [131, 118]).map((p) => ({ ...p, rotation: 1 as const })),
    );
    build(simulation, machine('extractor', 130, 109));
  },
  1500: (simulation) => build(simulation, { type: 'conveyor', x: 129, y: 119, rotation: 0 }),
  1700: (simulation) => build(simulation, { type: 'conveyor', x: 129, y: 119, rotation: 1 }),
};

function play(simulation: Simulation, until: number): void {
  while (simulation.state.tick < until) {
    script[simulation.state.tick]?.(simulation);
    simulation.tick();
  }
}

describe('bookkeeping', () => {
  test('no item appears or vanishes, whatever is built or demolished', () => {
    const simulation = sandbox(0);
    for (let until = 50; until <= 4000; until += 50) {
      play(simulation, until);
      expectAccountsToBalance(simulation, PLENTY);
    }
    expect(engineOf(simulation).stage).toBe(1);
  });

  test('the same commands give the same state, however the ticks are grouped', () => {
    const one = sandbox(0);
    play(one, 10_000);
    const two = sandbox(0);
    for (let until = 0; until < 10_000; until = Math.min(10_000, until + 37)) play(two, until);
    play(two, 10_000);
    expect(hash(two)).toBe(hash(one));
  });

  test.each([333, 705, 1603])('a save at tick %i continues exactly like the original', (tick) => {
    const original = sandbox(0);
    play(original, tick);
    const loaded = new Simulation(parseSave(serializeSave(original.state, 0)).state);
    expect(loaded.state).toEqual(original.state);
    play(original, 3000);
    play(loaded, 3000);
    expect(hash(loaded)).toBe(hash(original));
  });

  test('a restored simulation does not share data with the save it came from', () => {
    const simulation = sandbox(0);
    buildFoundry(simulation);
    const copy = new Simulation(simulation.state);
    ticks(copy, 200);
    expect(simulation.state.tick).toBe(0);
    expect(simulation.state.statistics.extracted).toEqual({});
  });
});

describe('save files', () => {
  test('carry a version and the time', () => {
    const save = parseSave(serializeSave(sandbox(0).state, 1234));
    expect(save).toMatchObject({ version: 12, savedAt: 1234 });
  });

  test.each([
    ['not JSON', 'oops'],
    ['another version', JSON.stringify({ version: 99, savedAt: 0, state: {} })],
    ['a damaged state', serializeSave(sandbox(0).state, 0).replace('"tick":0', '"tick":"x"')],
    [
      'an unknown item',
      serializeSave(sandbox(0).state, 0).replace('"totals":{}', '"totals":{"gold":1}'),
    ],
  ])('reject %s', (_name, text) => {
    expect(() => parseSave(text)).toThrow();
  });
});
