import { describe, expect, test } from 'vitest';
import { Simulation } from '../../src/simulation/simulation';
import {
  beltItems,
  build,
  editState,
  line,
  machine,
  machineAt,
  run,
  SEED,
  ticks,
  tickUntil,
} from './factory';

const status = (simulation: Simulation, x: number, y: number) => {
  const inspection = simulation.inspect(machineAt(simulation, x, y).id);
  return inspection?.kind === 'machine' ? inspection.status : undefined;
};

describe('extractor', () => {
  test('makes one ore every 40 ticks and stops when its output is full', () => {
    const simulation = new Simulation(SEED);
    build(simulation, machine('extractor', 128, 109));
    ticks(simulation, 40);
    expect(machineAt(simulation, 128, 109).output).toEqual({});
    ticks(simulation, 1);
    expect(machineAt(simulation, 128, 109).output).toEqual({ iron_ore: 1 });
    expect(status(simulation, 128, 109)).toBe('working');
    ticks(simulation, 40);
    expect(machineAt(simulation, 128, 109).output).toEqual({ iron_ore: 2 });
    ticks(simulation, 400);
    expect(machineAt(simulation, 128, 109).output).toEqual({ iron_ore: 2 });
    expect(status(simulation, 128, 109)).toBe('output_full');
    expect(simulation.state.statistics.extracted).toEqual({ iron_ore: 2 });
  });

  test('puts its ore on the conveyor at its port, 30 per minute', () => {
    const simulation = new Simulation(SEED);
    build(simulation, machine('extractor', 128, 109), ...line([129, 111], [100, 111]));
    ticks(simulation, 1200 + 40);
    const items = simulation.state.buildings.flatMap((b) => (b.type === 'conveyor' ? b.items : []));
    expect(items).toHaveLength(30);
    expect(simulation.state.statistics.extracted).toEqual({ iron_ore: 30 });
  });

  test('cannot work a deposit that has no recipe yet', () => {
    const simulation = new Simulation(SEED);
    const placements = [machine('extractor', 147, 130)];
    expect(simulation.world.depositAt(147, 130)).toBe('copper_ore');
    expect(run(simulation, { type: 'place_buildings', placements })).toMatchObject({
      reason: 'deposit_unusable',
    });
  });
});

describe('furnace', () => {
  /** A furnace at 110, 110 facing south, with ore waiting on the conveyors to the north. */
  function withOre(conveyors: number) {
    const simulation = new Simulation(SEED);
    const belt = line([111, 110 - conveyors], [111, 109]);
    build(simulation, machine('furnace', 110, 110), ...belt);
    return editState(simulation, (state) => {
      for (const building of state.buildings)
        if (building.type === 'conveyor')
          building.items = [192, 128, 64, 0].map((pos) => ({ item: 'iron_ore', pos, from: 0 }));
    });
  }

  test('waits for ore', () => {
    const simulation = new Simulation(SEED);
    build(simulation, machine('furnace', 110, 110));
    ticks(simulation, 100);
    expect(status(simulation, 110, 110)).toBe('no_input');
    expect(machineAt(simulation, 110, 110)).toMatchObject({ progress: 0, crafting: false });
  });

  test('smelts one plate from one ore, then stops with a full output and a full input', () => {
    const simulation = withOre(3);
    ticks(simulation, 1000);
    const furnace = machineAt(simulation, 110, 110);
    expect(furnace.output).toEqual({ iron_plate: 2 });
    expect(furnace.input).toEqual({ iron_ore: 2 });
    expect(status(simulation, 110, 110)).toBe('output_full');
    // 12 ore on the belts: 2 became plates, 2 are in the furnace, and 8 wait in line.
    expect([107, 108, 109].flatMap((y) => [...beltItems(simulation, 111, y)])).toHaveLength(8);
    expect(simulation.state.statistics).toMatchObject({
      crafted: { iron_plate: 2 },
      consumed: { iron_ore: 2 },
    });
  });

  test('takes 40 ticks for a plate', () => {
    const simulation = withOre(2);
    tickUntil(simulation, () => machineAt(simulation, 110, 110).crafting);
    ticks(simulation, 39);
    expect(machineAt(simulation, 110, 110).output.iron_plate ?? 0).toBe(0);
    ticks(simulation, 1);
    expect(machineAt(simulation, 110, 110).output).toEqual({ iron_plate: 1 });
  });

  test('refuses what it cannot smelt, and the conveyor says so', () => {
    const simulation = new Simulation(SEED);
    build(simulation, machine('furnace', 110, 110), ...line([111, 108], [111, 109]));
    const jammed = editState(simulation, (state) => {
      for (const building of state.buildings)
        if (building.type === 'conveyor' && building.y === 109)
          building.items = [{ item: 'iron_plate', pos: 0, from: 0 }];
    });
    ticks(jammed, 100);
    expect(beltItems(jammed, 111, 109)).toMatchObject([{ item: 'iron_plate', pos: 256 }]);
    const belt = jammed.buildingAt(111, 109);
    expect(jammed.inspect(belt?.id ?? 0)).toMatchObject({ kind: 'conveyor', status: 'refused' });
  });

  test('switching it off freezes the craft, and on resumes it', () => {
    const simulation = withOre(2);
    tickUntil(simulation, () => machineAt(simulation, 110, 110).progress >= 10_000);
    const { id, progress } = machineAt(simulation, 110, 110);
    expect(run(simulation, { type: 'set_enabled', id, enabled: false })).toEqual({ ok: true });
    ticks(simulation, 100);
    expect(machineAt(simulation, 110, 110).progress).toBe(progress);
    expect(status(simulation, 110, 110)).toBe('disabled');
    run(simulation, { type: 'set_enabled', id, enabled: true });
    simulation.tick();
    expect(machineAt(simulation, 110, 110).progress).toBe(progress + 1000);
  });

  test('only machines can be switched', () => {
    const simulation = new Simulation(SEED);
    build(simulation, ...line([100, 100], [100, 100]));
    const id = simulation.buildingAt(100, 100)?.id ?? 0;
    expect(run(simulation, { type: 'set_enabled', id, enabled: false })).toEqual({
      ok: false,
      reason: 'not_a_machine',
    });
  });

  test('machines side by side do not pass items directly', () => {
    const simulation = new Simulation(SEED);
    build(simulation, machine('extractor', 128, 109), machine('furnace', 128, 111));
    ticks(simulation, 300);
    expect(machineAt(simulation, 128, 111).input).toEqual({});
    expect(status(simulation, 128, 109)).toBe('output_full');
  });
});
