import { describe, expect, test } from 'vitest';
import { BUILDINGS } from '../../src/data/buildings';
import { ENGINE_STAGES } from '../../src/data/engine';
import { RECIPES } from '../../src/data/recipes';
import { ITEM_IDS, type ItemCounts, type ItemId } from '../../src/shared/items';
import { isDemonType, type MachineType } from '../../src/shared/building';
import {
  at,
  beltItems,
  build,
  coreOf,
  editState,
  engineOf,
  fill,
  line,
  machine,
  machineAt,
  run,
  sandbox,
  ticks,
} from './factory';

/** One machine with supplies, a generator and a pole. */
function workshop(type: MachineType, recipeId: string, input: ItemCounts) {
  const simulation = sandbox();
  build(simulation, machine(type, 100, 100, 0));
  build(simulation, { type: 'generator', x: 96, y: 100, rotation: 0 });
  build(simulation, { type: 'power_pole', x: 99, y: 99, rotation: 0 });
  build(simulation, { type: 'infernal_generator', x: 100, y: 104, rotation: 0 });
  build(simulation, { type: 'infernal_pole', x: 103, y: 103, rotation: 0 });
  return editState(simulation, (state) => {
    for (const b of state.planets.home.buildings) {
      if (b.type === type) Object.assign(b, { recipeId, input: { ...input } });
      if (b.type === 'generator') b.fuel = { coal: 2 };
      if (b.type === 'infernal_generator') b.fuel = { refined_essence: 2 };
    }
  });
}

describe('recipes', () => {
  const made = Object.entries(RECIPES).filter(
    ([, { machine: type }]) => BUILDINGS[type].placement !== 'deposit' && !isDemonType(type),
  );
  test.each(made)(
    '%s takes its inputs and its time',
    (id, { machine: type, inputs, output, ticks: time, power }) => {
      const simulation = workshop(type, id, inputs);
      ticks(simulation, time);
      expect(machineAt(simulation, 100, 100).output).toEqual({});
      ticks(simulation, 1);
      expect(machineAt(simulation, 100, 100).output).toEqual({ [output.item]: output.count });
      ticks(simulation, time * 2);
      expect(machineAt(simulation, 100, 100).output).toEqual({ [output.item]: output.count });
      const fuel = power?.kind === 'infernal' ? 'refined_essence' : 'coal';
      for (const item of ITEM_IDS)
        expect(simulation.state.statistics.consumed[item] ?? 0).toBe(
          (inputs[item] ?? 0) + (item === fuel && type !== 'furnace' ? 1 : 0),
        );
    },
  );

  test.each([
    ['iron_ore', 130, 107],
    ['copper_ore', 147, 130],
    ['coal', 124, 147],
    ['stone', 107, 124],
  ] as const)('an extractor on %s extracts it', (item, x, y) => {
    const simulation = sandbox();
    build(simulation, machine('extractor', x, y));
    ticks(simulation, 41);
    expect(machineAt(simulation, x, y).output).toEqual({ [item]: 1 });
  });

  test('everything the Engine asks for can be made', () => {
    const outputs = new Set<ItemId>(Object.values(RECIPES).map(({ output }) => output.item));
    expect(ENGINE_STAGES).toHaveLength(15);
    for (const { demand } of ENGINE_STAGES)
      for (const item of Object.keys(demand)) expect(outputs).toContain(item);
  });
});

describe('choosing recipes', () => {
  test('an assembler waits for a recipe, then takes only what it needs, through both ports', () => {
    const simulation = sandbox();
    build(simulation, machine('assembler', 100, 100, 0));
    const [top, bottom] = [line([95, 100], [99, 100]), line([95, 102], [99, 102])];
    build(simulation, ...top, ...bottom);
    const fed = editState(simulation, (state) => {
      fill(state, top, 'iron_plate');
      fill(state, bottom, 'copper_plate');
    });
    const { id } = at(fed, 100, 100);
    ticks(fed, 100);
    expect(machineAt(fed, 100, 100).input).toEqual({});
    expect(fed.inspect(id)).toMatchObject({ status: 'no_recipe' });

    expect(run(fed, { type: 'set_recipe', id, recipeId: 'smelt_iron_plate' })).toEqual({
      ok: false,
      reason: 'wrong_recipe',
    });
    expect(run(fed, { type: 'set_recipe', id, recipeId: 'assemble_relay' })).toEqual({ ok: true });
    ticks(fed, 100);
    // One craft's worth in progress and two in the buffer.
    expect(machineAt(fed, 100, 100)).toMatchObject({
      crafting: true,
      input: { iron_plate: 2, copper_plate: 4 },
    });

    const before = structuredClone(coreOf(fed).stock);
    run(fed, { type: 'set_recipe', id, recipeId: 'assemble_cog' });
    expect(machineAt(fed, 100, 100)).toMatchObject({ crafting: false, progress: 0, input: {} });
    expect(coreOf(fed).stock.iron_plate).toBe((before.iron_plate ?? 0) + 3);
    expect(coreOf(fed).stock.copper_plate).toBe((before.copper_plate ?? 0) + 6);
  });

  test('only assemblers let the player choose', () => {
    const simulation = sandbox();
    build(simulation, machine('furnace', 100, 100));
    const { id } = at(simulation, 100, 100);
    expect(run(simulation, { type: 'set_recipe', id, recipeId: 'smelt_iron_plate' })).toEqual({
      ok: false,
      reason: 'wrong_recipe',
    });
  });

  test('a furnace switches to another ore once it is empty', () => {
    const simulation = sandbox();
    const [into, out] = [line([95, 100], [99, 100]), line([102, 100], [110, 100])];
    build(simulation, machine('furnace', 100, 100, 0), ...into);
    const fed = editState(simulation, (state) => {
      fill(state, into.slice(0, 4), 'copper_ore');
      fill(state, into.slice(4), 'iron_ore');
    });
    ticks(fed, 400);
    // The plates have nowhere to go, so it is not empty and copper has to wait.
    expect(machineAt(fed, 100, 100).recipeId).toBe('smelt_iron_plate');
    expect(fed.inspect(at(fed, 99, 100).id)).toMatchObject({ status: 'waiting' });
    build(fed, ...out);
    ticks(fed, 400);
    expect(machineAt(fed, 100, 100).recipeId).toBe('smelt_copper_plate');
    expect(beltItems(fed, 110, 100).map(({ item }) => item)).toContain('iron_plate');
  });
});

test('the Engine goes through all its stages', () => {
  const simulation = sandbox(0);
  const north = [126, 127, 128, 129].map((x) => line([x, 108], [x, 123]));
  for (const belt of north) build(simulation, ...belt);
  let fed = simulation;
  ENGINE_STAGES.forEach(({ demand }, stage) => {
    expect(engineOf(fed).stage).toBe(stage);
    for (let round = 0; engineOf(fed).stage === stage && round < 20; round++) {
      fed = editState(fed, (state) => {
        const items = Object.keys(demand) as ItemId[];
        north.forEach((belt, i) => fill(state, belt, items[i % items.length] ?? 'coal'));
      });
      ticks(fed, 300);
    }
  });
  const { stage, totals } = engineOf(fed);
  expect(stage).toBe(15);
  expect(totals).toMatchObject({ iron_plate: 1900, cog: 150 });
  expect(totals.steel).toBeGreaterThanOrEqual(2350);
  // It keeps eating after the last stage.
  expect(totals.fettered_core).toBeGreaterThan(350);
});

test('production rates cover the last minute', () => {
  const simulation = sandbox();
  build(simulation, machine('extractor', 130, 107), ...line([131, 109], [131, 111]));
  build(simulation, machine('furnace', 130, 112), ...line([131, 114], [131, 123]));
  ticks(simulation, 2400);
  const rate = (item: ItemId) => simulation.rates.find((entry) => entry.item === item);
  expect(rate('iron_ore')).toEqual({ item: 'iron_ore', produced: 30, consumed: 30 });
  expect(rate('iron_plate')).toEqual({ item: 'iron_plate', produced: 30, consumed: 30 });
  run(simulation, { type: 'remove_building', id: at(simulation, 130, 107).id });
  ticks(simulation, 2400);
  expect(rate('iron_ore')).toBeUndefined();
});
