import { describe, expect, test } from 'vitest';
import type { Placement } from '../../src/shared/building';
import { Simulation } from '../../src/simulation/simulation';
import { parseSave, serializeSave } from '../../src/saves/saveGame';
import { at, build, editState, hash, line, machineAt, run, sandbox, ticks } from './factory';

const one = (type: Placement['type'], x: number, y: number): Placement => ({
  type,
  x,
  y,
  rotation: 0,
});
const COAL_J = 3_600_000;

/** Assemblers that never run out of plates, and generators with coal, on given tiles. */
function plant(setup: {
  generators: [number, number, coal: number][];
  assemblers: [number, number][];
  poles: [number, number][];
}) {
  const simulation = sandbox();
  for (const [x, y] of setup.generators) build(simulation, one('generator', x, y));
  for (const [x, y] of setup.assemblers) {
    build(simulation, one('assembler', x, y));
    run(simulation, { type: 'set_recipe', id: at(simulation, x, y).id, recipeId: 'assemble_cog' });
  }
  for (const [x, y] of setup.poles) build(simulation, one('power_pole', x, y));
  return editState(simulation, (state) => {
    for (const b of state.planets.home.buildings) {
      if (b.type === 'assembler') b.input = { iron_plate: 1000 };
      const found = setup.generators.find(([x, y]) => b.x === x && b.y === y);
      if (b.type === 'generator' && found?.[2]) b.fuel = { coal: found[2] };
    }
  });
}
const generatorAt = (simulation: Simulation, x: number, y: number) => {
  const building = at(simulation, x, y);
  if (building.type !== 'generator') throw new Error('Not a generator');
  return building;
};

describe('power', () => {
  test('a machine without a network makes no progress and says so', () => {
    const simulation = plant({ generators: [], assemblers: [[100, 100]], poles: [] });
    ticks(simulation, 100);
    expect(machineAt(simulation, 100, 100)).toMatchObject({ crafting: true, progress: 0 });
    const { id } = at(simulation, 100, 100);
    expect(simulation.inspect(id)).toMatchObject({ status: 'no_power' });
    expect(simulation.powerOf(id)).toBe(0);
  });

  test('full power: one craft takes 40 ticks and burns exactly the energy used', () => {
    const simulation = plant({
      generators: [[96, 100, 2]],
      assemblers: [[100, 100]],
      poles: [[99, 99]],
    });
    ticks(simulation, 1); // Starts the craft.
    ticks(simulation, 40);
    expect(machineAt(simulation, 100, 100).output).toEqual({ cog: 1 });
    // 150 kW for 40 ticks of a twentieth of a second.
    expect(generatorAt(simulation, 96, 100)).toMatchObject({
      fuel: { coal: 1 },
      energy: COAL_J - 150_000 * 2,
    });
    expect(simulation.state.statistics.consumed.coal).toBe(1);
  });

  test('a shortage slows machines in proportion', () => {
    // Eight assemblers around a gap want 1200 kW from one generator of 900.
    const assemblers = Array.from({ length: 9 }, (_, i): [number, number] => [
      100 + (i % 3) * 3,
      100 + Math.floor(i / 3) * 3,
    ]).filter(([x, y]) => x !== 103 || y !== 103);
    const simulation = plant({
      generators: [[96, 100, 2]],
      assemblers,
      poles: [
        [99, 99],
        [99, 105],
        [109, 102],
        [104, 99],
        [104, 109],
      ],
    });
    ticks(simulation, 2);
    const { id } = at(simulation, 106, 106);
    expect(simulation.powerOf(id)).toBe(750);
    expect(simulation.inspect(id)).toMatchObject({ status: 'low_power' });
    ticks(simulation, 9);
    for (const [x, y] of assemblers) expect(machineAt(simulation, x, y).progress).toBe(7500);
  });

  test('separate networks stay separate, until a pole joins them', () => {
    const simulation = plant({
      generators: [[96, 100, 2]],
      assemblers: [
        [100, 100],
        [116, 100],
      ],
      poles: [
        [99, 99],
        [115, 99],
      ],
    });
    const far = at(simulation, 116, 100).id;
    ticks(simulation, 5);
    expect(simulation.powerOf(far)).toBe(0);
    build(simulation, one('power_pole', 106, 99));
    ticks(simulation, 1);
    // 106 is 7 from 99 but 9 from 115.
    expect(simulation.powerOf(far)).toBe(0);
    build(simulation, one('power_pole', 108, 99));
    ticks(simulation, 1);
    expect(simulation.powerOf(far)).toBe(1000);
    expect(simulation.powerLines).toHaveLength(3);
  });

  test('generators share by age, and burn nothing without demand', () => {
    const simulation = plant({
      generators: [
        [96, 100, 2],
        [96, 102, 2],
      ],
      assemblers: [[100, 100]],
      poles: [[98, 101]],
    });
    const { id } = at(simulation, 100, 100);
    run(simulation, { type: 'set_enabled', id, enabled: false });
    ticks(simulation, 50);
    expect(generatorAt(simulation, 96, 100)).toMatchObject({ fuel: { coal: 2 }, energy: 0 });
    run(simulation, { type: 'set_enabled', id, enabled: true });
    ticks(simulation, 50);
    expect(generatorAt(simulation, 96, 100).energy).toBeGreaterThan(0);
    expect(generatorAt(simulation, 96, 102)).toMatchObject({ fuel: { coal: 2 }, energy: 0 });
  });

  test('a generator takes coal from a conveyor, nothing else, and stops when it runs out', () => {
    const simulation = sandbox();
    build(simulation, one('generator', 100, 100), ...line([95, 100], [99, 100]));
    const id = at(simulation, 99, 100).id;
    const load = (item: 'coal' | 'stone') =>
      editState(simulation, (state) => {
        for (const b of state.planets.home.buildings)
          if (b.id === id && b.type === 'conveyor') b.items = [{ item, pos: 0, from: 0 }];
      });
    const [coal, stone] = [load('coal'), load('stone')];
    ticks(coal, 30);
    ticks(stone, 30);
    expect(generatorAt(coal, 100, 100).fuel).toEqual({ coal: 1 });
    expect(generatorAt(stone, 100, 100).fuel).toEqual({});
    expect(stone.inspect(id)).toMatchObject({ status: 'refused' });
  });

  test('a powered factory continues identically after a save', () => {
    const start = plant({
      generators: [[96, 100, 1]],
      assemblers: [
        [100, 100],
        [100, 103],
      ],
      poles: [[99, 102]],
    });
    ticks(start, 77);
    const loaded = new Simulation(parseSave(serializeSave(start.state, 0)).state);
    expect(loaded.powerOf(at(loaded, 100, 100).id)).toBe(1000);
    ticks(start, 500);
    ticks(loaded, 500);
    expect(hash(loaded)).toBe(hash(start));
  });
});
