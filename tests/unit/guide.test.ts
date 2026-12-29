import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { openSave } from '../../src/app/openSave';
import { type PlanetId } from '../../src/shared/planet';
import { BUILDINGS } from '../../src/data/buildings';
import { type Tile } from '../../src/shared/building';
import type { GuideStep } from '../../src/shared/guide';
import { type ItemId } from '../../src/shared/items';
import { TECHNOLOGY_IDS } from '../../src/shared/technology';
import { Simulation } from '../../src/simulation/simulation';
import { guideText } from '../../src/ui/guideText';
import {
  at,
  build,
  buildFoundry,
  editState,
  fill,
  line,
  machine,
  machineAt,
  run,
  sandbox,
  SEED,
  ticks,
  type EditableState,
} from './factory';

describe('the first steps', () => {
  test('lead from the ore to the Engine', () => {
    const simulation = new Simulation(SEED);
    expect(simulation.guide).toEqual({
      kind: 'extract',
      building: 'extractor',
      item: 'iron_ore',
      distance: 20,
      direction: 'north',
    });
    build(simulation, machine('extractor', 130, 109));
    expect(simulation.guide).toEqual({ kind: 'build', building: 'furnace', item: 'iron_plate' });
    build(simulation, machine('furnace', 130, 113));
    expect(simulation.guide).toEqual({ kind: 'lead', item: 'iron_ore', to: 'furnace' });
    build(simulation, ...line([131, 111], [131, 112]));
    ticks(simulation, 120);
    expect(simulation.guide).toEqual({ kind: 'lead', item: 'iron_plate', to: 'engine' });
    build(simulation, ...line([131, 115], [131, 123]));
    ticks(simulation, 200);
    expect(simulation.guide).toEqual({ kind: 'feeding' });
  });

  test('do not hold up a player who does things in another order', () => {
    const simulation = new Simulation(SEED);
    build(simulation, machine('furnace', 130, 113));
    expect(simulation.guide).toMatchObject({ kind: 'extract' });
    build(simulation, machine('extractor', 130, 109));
    expect(simulation.guide).toEqual({ kind: 'lead', item: 'iron_ore', to: 'furnace' });
  });

  test('notice when a line that worked runs dry or backs up', () => {
    const simulation = sandbox(0);
    buildFoundry(simulation);
    ticks(simulation, 600);
    expect(simulation.guide).toEqual({ kind: 'feeding' });
    const remove = (x: number, y: number) =>
      run(simulation, { type: 'remove_building', id: at(simulation, x, y).id });
    for (const x of [129, 131]) remove(x, 111);
    ticks(simulation, 1500);
    expect(simulation.guide).toEqual({ kind: 'lead', item: 'iron_ore', to: 'furnace' });
    for (const x of [129, 131]) {
      build(simulation, { type: 'conveyor', x, y: 111, rotation: 1 });
      remove(x, 115);
    }
    ticks(simulation, 1500);
    expect(simulation.guide).toEqual({ kind: 'lead', item: 'iron_plate', to: 'engine' });
  });

  test('name what blocks the Engine, but not a dead end while the same comes another way', () => {
    const blocked = (foundry: boolean) => {
      const start = sandbox(0);
      if (foundry) buildFoundry(start);
      build(start, { type: 'conveyor', x: 123, y: 128, rotation: 0 });
      // Cogs, which the Engine does not want yet, and an iron plate behind them.
      const simulation = editState(start, (state) => {
        fill(state, line([123, 128], [123, 128]), 'cog');
        for (const b of state.planets.home.buildings)
          if (b.type === 'conveyor' && b.x === 123)
            (b.items.at(-1) ?? { item: '' }).item = 'iron_plate';
      });
      ticks(simulation, 1500);
      return simulation.guide;
    };
    expect(blocked(false)).toEqual({ kind: 'blocked', item: 'cog' });
    expect(blocked(true)).toEqual({ kind: 'feeding' });
  });

  test('name what is too slow, and not what waits for it', () => {
    const simulation = sandbox(1);
    // Two furnaces share the ore of one extractor.
    build(simulation, machine('extractor', 130, 107), ...line([131, 109], [131, 110]));
    build(simulation, { type: 'splitter', x: 131, y: 111, rotation: 1 });
    build(simulation, ...line([131, 112], [131, 113]), machine('furnace', 130, 114));
    build(simulation, ...line([131, 116], [131, 123]));
    build(simulation, ...line([132, 111], [134, 111]), machine('furnace', 134, 112));
    build(simulation, { type: 'conveyor', x: 135, y: 111, rotation: 1 });
    build(simulation, ...line([135, 114], [135, 118]), ...line([134, 118], [132, 118]));
    // Copper is done, so that only iron is left.
    const state = simulation.state as EditableState;
    for (const b of state.planets.home.buildings)
      if (b.type === 'engine') b.delivered = { copper_plate: 200, iron_plate: 1 };
    ticks(simulation, 2500);
    expect(simulation.guide).toEqual({ kind: 'more', building: 'extractor', item: 'iron_ore' });
  });

  test('do not ask for a line that stands and is only not filled yet', () => {
    const simulation = sandbox(0);
    build(simulation, machine('extractor', 130, 109));
    build(simulation, ...line([131, 111], [131, 112]), machine('furnace', 130, 113));
    ticks(simulation, 120);
    expect(simulation.guide).toEqual({ kind: 'lead', item: 'iron_plate', to: 'engine' });
    build(simulation, ...line([131, 115], [131, 123]));
    ticks(simulation, 1);
    expect(simulation.guide).toEqual({ kind: 'on_the_way', item: 'iron_plate', to: 'engine' });
    run(simulation, { type: 'remove_building', id: at(simulation, 131, 120).id });
    expect(simulation.guide).toEqual({ kind: 'lead', item: 'iron_plate', to: 'engine' });
  });

  /** A line that works, and where it goes: to the Core, and to the Engine too if there is a splitter. */
  const foundryToTheCore = (stage: number, share: boolean) => {
    const simulation = sandbox(stage);
    build(simulation, machine('extractor', 128, 109), machine('furnace', 128, 113));
    build(simulation, ...line([129, 111], [129, 112]), ...line([129, 115], [122, 115]));
    build(simulation, { type: 'conveyor', x: 122, y: 115, rotation: 1 });
    if (share) {
      build(simulation, { type: 'splitter', x: 126, y: 115, rotation: 2 });
      build(simulation, ...line([126, 116], [126, 123]));
    }
    const state = simulation.state as EditableState;
    for (const b of state.planets.home.buildings)
      if (b.type === 'engine') b.delivered = { iron_plate: 1, copper_plate: stage ? 200 : 0 };
    ticks(simulation, 2500);
    return simulation;
  };

  test('do not ask for another machine while a new one is still idle', () => {
    const simulation = sandbox(1);
    // The ore of two extractors for one furnace.
    build(simulation, machine('extractor', 130, 109), machine('extractor', 132, 109));
    build(simulation, ...line([133, 111], [132, 111]), ...line([131, 111], [131, 112]));
    build(simulation, machine('furnace', 130, 113), ...line([131, 115], [131, 123]));
    const state = simulation.state as EditableState;
    for (const b of state.planets.home.buildings)
      if (b.type === 'engine') b.delivered = { iron_plate: 1, copper_plate: 200 };
    ticks(simulation, 2500);
    expect(simulation.guide).toEqual({ kind: 'more', building: 'furnace', item: 'iron_plate' });
    build(simulation, machine('furnace', 134, 113));
    expect(simulation.guide).toEqual({ kind: 'lead', item: 'iron_ore', to: 'furnace' });
  });

  test('do not ask for a line to the Core that stands', () => {
    const simulation = foundryToTheCore(1, true);
    const state = simulation.state as EditableState;
    for (const b of state.planets.home.buildings) {
      if (b.type === 'core') b.stock = { iron_plate: 5, stone: 40 };
      if (b.type === 'engine') b.delivered = { iron_plate: 1 };
    }
    expect(simulation.guide).toEqual({
      kind: 'collect',
      item: 'iron_plate',
      have: 5,
      needed: 10,
      building: 'extractor',
    });
    // Low on what conveyors are made of, but more is coming.
    for (const b of state.planets.home.buildings)
      if (b.type === 'engine') b.delivered = { iron_plate: 1, copper_plate: 200 };
    expect(new Simulation(simulation.state).guide).toEqual({ kind: 'feeding' });
  });

  test('do not claim that the Engine is fed when all goes to the Core', () => {
    expect(foundryToTheCore(0, false).guide).toEqual({
      kind: 'lead',
      item: 'iron_plate',
      to: 'engine',
    });
  });

  test('advise against hoarding in the Core while the Engine waits', () => {
    const simulation = foundryToTheCore(1, true);
    expect(simulation.guide).toEqual({ kind: 'divert', item: 'iron_plate', to: 'engine' });
    // A loaded game has seen nothing yet, so it does not judge.
    expect(new Simulation(simulation.state).guide).toEqual({ kind: 'feeding' });
  });

  test('say how to get out of an empty Core', () => {
    const simulation = editState(new Simulation(SEED), (state) => {
      for (const b of state.planets.home.buildings) if (b.type === 'core') b.stock = { stone: 50 };
    });
    expect(simulation.guide).toEqual({ kind: 'recycle', building: 'extractor' });
  });
});

test('names the item that blocks a mixed conveyor into the Engine', () => {
  const simulation = sandbox(1);
  const belt = line([128, 120], [128, 123]);
  build(simulation, ...belt);
  const mixed = editState(simulation, (state) => {
    fill(state, belt, 'copper_plate');
    for (const b of state.planets.home.buildings) {
      if (b.type === 'engine') b.delivered = { iron_plate: 300, copper_plate: 1 };
      if (b.type === 'conveyor' && b.y === 123 && b.items[0]) b.items[0].item = 'iron_plate';
    }
  });
  ticks(mixed, 100);
  expect(mixed.guide).toEqual({ kind: 'blocked', item: 'iron_plate' });
});

describe('a jam', () => {
  /** A furnace whose line holds iron ore behind some other item. */
  const jam = (front: ItemId, last: 'conveyor' | 'splitter' = 'conveyor') => {
    const start = sandbox(1);
    const belt = line([129, 109], [129, 112]);
    build(start, ...belt, machine('furnace', 128, 113));
    if (last === 'splitter') build(start, { type: 'splitter', x: 129, y: 112, rotation: 1 });
    const simulation = editState(start, (state) => {
      fill(state, belt, 'iron_ore');
      for (const b of state.planets.home.buildings) {
        if (b.type === 'splitter') b.item = front;
        else if (b.type === 'conveyor' && b.y === 112 && b.items[0]) b.items[0].item = front;
      }
    });
    ticks(simulation, 100);
    return simulation;
  };
  const where = { at: { x: 129, y: 112 }, distance: 16, direction: 'north' };

  test('is named with its place, on a conveyor and in a splitter', () => {
    for (const holder of ['conveyor', 'splitter'] as const)
      expect(jam('cog', holder).guide).toEqual({
        kind: 'jammed',
        item: 'cog',
        holder,
        to: 'furnace',
        ...where,
      });
  });

  test('is over once the conveyor is drawn anew', () => {
    const simulation = jam('cog');
    run(simulation, { type: 'remove_building', id: at(simulation, 129, 112).id });
    build(simulation, { type: 'conveyor', x: 129, y: 112, rotation: 1 });
    ticks(simulation, 100);
    expect(simulation.guide.kind).not.toBe('jammed');
    expect(machineAt(simulation, 128, 113).crafting).toBe(true);
  });

  test('is not an item that only waits for its turn, or one with nothing useful behind it', () => {
    expect(jam('copper_ore').guide.kind).not.toBe('jammed');
    const simulation = editState(jam('cog'), (state) => {
      fill(state, line([129, 109], [129, 112]), 'cog');
    });
    ticks(simulation, 100);
    expect(simulation.guide.kind).not.toBe('jammed');
  });

  /** The last save, with an item of a line exchanged and more to do for the Engine. */
  const spoiled = (planet: PlanetId, tile: Tile, item: ItemId) => {
    const saved = openSave(readFileSync('tests/fixtures/save-v5.json', 'utf8'));
    const simulation = editState(saved, (state) => {
      for (const b of state.planets.home.buildings)
        if (b.type === 'engine') Object.assign(b, { stage: 13, delivered: {} });
      for (const b of state.planets[planet]?.buildings ?? [])
        if (b.type === 'conveyor' && b.x === tile.x && b.y === tile.y && b.items[0])
          b.items[0].item = item;
    });
    expect(saved.guide.kind).not.toBe('jammed');
    ticks(simulation, 1200);
    return simulation;
  };

  test('is found in a large factory, where it once stopped a whole game', () => {
    const at = { x: 121, y: 156 };
    expect(spoiled('home', at, 'coal').guide).toMatchObject({
      kind: 'jammed',
      item: 'coal',
      to: 'soul_forge',
      at,
    });
  });

  test('is found on the other planet as well', () => {
    const at = { x: 110, y: 157 };
    expect(spoiled('frozen', at, 'still_iron').guide).toMatchObject({
      kind: 'jammed',
      item: 'still_iron',
      to: 'heater',
      at,
      on: 'frozen',
    });
  });

  test('is put into words that say where to look and what to do', () => {
    const { guide, progress } = jam('cog');
    const text =
      'Cog is stuck on a Conveyor into a Furnace, which cannot use it: 16 tiles north of the Engine, at 129, 112. Demolish that Conveyor and place it again.';
    expect(guideText(guide, progress)).toBe(text);
    expect(guideText({ ...guide, on: 'frozen' }, progress, 'frozen')).toBe(
      text.replace('the Engine', 'the Core'),
    );
  });
});

describe('Demon Engines', () => {
  /** Steel is all that is missing, and one busy Arc Furnace makes it. */
  const short = (stage: number) => {
    const simulation = sandbox(stage);
    // All that steel comes from.
    build(simulation, machine('extractor', 130, 107), machine('extractor', 124, 147));
    build(simulation, machine('furnace', 90, 100), machine('arc_furnace', 100, 100, 0));
    build(simulation, { type: 'generator', x: 96, y: 100, rotation: 0 });
    build(simulation, { type: 'power_pole', x: 99, y: 99, rotation: 0 });
    build(simulation, ...line([103, 101], [123, 128]));
    return editState(simulation, (state) => {
      for (const b of state.planets.home.buildings) {
        if (b.type === 'engine') b.delivered = { steel: 1, fettered_core: 150 };
        if (b.type === 'generator') Object.assign(b, { energy: 1e9 });
        if (b.type === 'furnace') Object.assign(b, { recipeId: 'smelt_iron_plate' });
        if (b.type === 'arc_furnace')
          Object.assign(b, { recipeId: 'forge_steel', input: { iron_plate: 900, coal: 300 } });
      }
      state.statistics.crafted = { steel: 1, iron_plate: 1 };
      state.statistics.extracted = { iron_ore: 1, coal: 1 };
    });
  };

  test('are advised once they are open, and then what they need', () => {
    const simulation = short(11);
    ticks(simulation, 3000);
    expect(simulation.guide).toEqual({ kind: 'build', building: 'demon_forge', item: 'steel' });
    build(simulation, machine('demon_forge', 80, 100, 0));
    // Nothing makes essence here, so the guide goes back to where it comes from.
    expect(simulation.guide).toMatchObject({ kind: 'extract', item: 'soul_essence' });
  });

  test('that corrupt machines lead to a Ward, and it to infernal power', () => {
    const simulation = editState(short(11), (state) => {
      state.planets.home.corruption = [{ x: 203, y: 203, reach: 9600 }];
      state.technologies = [...TECHNOLOGY_IDS];
    });
    ticks(simulation, 1);
    expect(simulation.guide).toEqual({ kind: 'ward', building: 'arc_furnace' });
    build(simulation, { type: 'ward', x: 100, y: 104, rotation: 0 });
    expect(simulation.guide).toMatchObject({ kind: 'build', building: 'infernal_generator' });
    build(simulation, { type: 'infernal_generator', x: 100, y: 108, rotation: 0 });
    const state = simulation.state as EditableState;
    for (const b of state.planets.home.buildings)
      if (b.type === 'infernal_generator') b.energy = 1e9;
    expect(new Simulation(simulation.state).guide).toEqual({
      kind: 'connect',
      building: 'ward',
      power: 'infernal',
    });
    build(simulation, { type: 'infernal_pole', x: 102, y: 106, rotation: 0 });
    expect(new Simulation(simulation.state).guide).toEqual({ kind: 'feeding' });
  });

  test('a machine that corruption slows down still counts as busy', () => {
    const simulation = editState(short(10), (state) => {
      state.planets.home.corruption = [{ x: 203, y: 203, reach: 9600 }];
      for (const b of state.planets.home.buildings)
        if (b.type === 'engine')
          Object.assign(b, { stage: 9, delivered: { fettered_core: 100, steel: 1 } });
    });
    ticks(simulation, 3000);
    expect(simulation.guide).toMatchObject({ kind: 'more', building: 'arc_furnace' });
  });
});

test('the text says which planet it means, unless that is in view', () => {
  const { progress } = sandbox();
  const lead: GuideStep = { kind: 'lead', item: 'coal', to: 'core' };
  const text = 'Draw a conveyor that brings Coal to the Core.';
  expect(guideText(lead, progress, 'home')).toBe(text);
  expect(guideText(lead, progress, 'frozen')).toBe(`On Cinder: ${text}`);
  expect(guideText({ ...lead, on: 'frozen' }, progress, 'home')).toBe(`On Rime: ${text}`);
  expect(guideText({ ...lead, on: 'frozen' }, progress, 'frozen')).toBe(text);
  // These are true everywhere.
  for (const step of [
    { kind: 'done' },
    { kind: 'feeding' },
    { kind: 'research', insight: 2 },
  ] as const)
    expect(guideText(step, progress, 'frozen')).not.toContain('Cinder');
});

test('the text names buildings and items as the player knows them', () => {
  const simulation = new Simulation(SEED);
  expect(guideText(simulation.guide, simulation.progress)).toBe(
    'Place an Extractor on Iron Ore, about 20 tiles north of the Engine.',
  );
  expect(BUILDINGS.extractor.name).toBe('Extractor');
  expect(at(simulation, 128, 128).type).toBe('engine');
});
