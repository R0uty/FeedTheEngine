import { describe, expect, test } from 'vitest';
import { ENGINE_STAGES } from '../../src/data/engine';
import type { Placement } from '../../src/shared/building';
import type { ItemId } from '../../src/shared/items';
import { Simulation } from '../../src/simulation/simulation';
import {
  at,
  build,
  coreOf,
  editState,
  expectAccountsToBalance,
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
  recipeId?: string;
  technologies?: string[];
  coal?: number;
  essence?: number;
}

/** A Soul Forge in reach of both kinds of power. */
function forge({ recipeId = 'forge_soulsteel', technologies, coal = 2, essence = 2 }: Setup = {}) {
  const simulation = sandbox();
  build(simulation, machine('soul_forge', 100, 100, 0));
  build(simulation, one('generator', 96, 100), one('power_pole', 99, 99));
  build(simulation, one('infernal_generator', 100, 104), one('infernal_pole', 103, 103));
  run(simulation, { type: 'set_recipe', id: at(simulation, 100, 100).id, recipeId });
  return editState(simulation, (state) => {
    if (technologies) state.technologies = technologies as typeof state.technologies;
    for (const b of state.planets.home.buildings) {
      if (b.type === 'soul_forge') b.input = { soul_essence: 4, refined_essence: 2, steel: 4 };
      if (b.type === 'generator' && coal) b.fuel = { coal };
      if (b.type === 'infernal_generator' && essence) b.fuel = { refined_essence: essence };
    }
  });
}
const energyAt = (simulation: Simulation, x: number, y: number) => {
  const building = at(simulation, x, y);
  if (!('energy' in building)) throw new Error('Not a generator');
  return building.energy;
};

describe('the two kinds of power', () => {
  test('the recipe decides which kind a Soul Forge uses, and how much', () => {
    const soulsteel = forge();
    ticks(soulsteel, 81);
    expect(machineAt(soulsteel, 100, 100).output).toEqual({ soulsteel: 1 });
    expect(soulsteel.state.statistics.consumed).toMatchObject({ refined_essence: 2, steel: 2 });
    expect(soulsteel.state.statistics.consumed.coal).toBeUndefined();
    // 900 kW for 80 ticks.
    expect(energyAt(soulsteel, 100, 104)).toBe(14_400_000 - 900_000 * 4);

    const essence = forge({ recipeId: 'refine_essence' });
    ticks(essence, 81);
    expect(machineAt(essence, 100, 100).output).toEqual({ refined_essence: 1 });
    expect(energyAt(essence, 96, 100)).toBe(3_600_000 - 300_000 * 4);
    expect(energyAt(essence, 100, 104)).toBe(0);
  });

  test('a change of recipe changes the kind at once', () => {
    const simulation = forge({ essence: 0 });
    const { id } = at(simulation, 100, 100);
    ticks(simulation, 5);
    expect(simulation.powerOf(id)).toBe(0);
    expect(simulation.inspect(id)).toMatchObject({
      status: 'no_power',
      powerKind: 'infernal',
      powerKW: 900,
    });
    run(simulation, { type: 'set_recipe', id, recipeId: 'refine_essence' });
    expect(simulation.powerOf(id)).toBe(1000);
    expect(simulation.inspect(id)).toMatchObject({ powerKind: 'normal', powerKW: 300 });
  });

  test('a shortage of one kind leaves the other alone', () => {
    const simulation = forge({ coal: 0 });
    build(simulation, machine('assembler', 97, 96, 0));
    const assembler = at(simulation, 97, 96).id;
    run(simulation, { type: 'set_recipe', id: assembler, recipeId: 'assemble_cog' });
    const starved = editState(simulation, (state) => {
      for (const b of state.planets.home.buildings)
        if (b.type === 'assembler') b.input = { iron_plate: 2 };
    });
    ticks(starved, 5);
    expect(starved.power.normal).toMatchObject({ demandKW: 150, supplyKW: 0, shortage: true });
    expect(starved.power.infernal).toEqual({ demandKW: 900, supplyKW: 3600, shortage: false });
    expect(starved.powerOf(at(starved, 100, 100).id)).toBe(1000);
    expect(starved.powerOf(assembler)).toBe(0);
  });

  test('one Infernal Generator runs four Soul Forges, and a fifth slows all', () => {
    const run5 = (count: number) => {
      const simulation = sandbox();
      build(simulation, one('infernal_generator', 100, 100), one('infernal_pole', 103, 103));
      const places = [
        [103, 100],
        [100, 103],
        [104, 104],
        [97, 101],
        [97, 97],
      ].slice(0, count);
      for (const [x = 0, y = 0] of places) build(simulation, machine('soul_forge', x, y, 0));
      build(simulation, one('infernal_pole', 99, 100));
      const working = editState(simulation, (state) => {
        for (const b of state.planets.home.buildings) {
          if (b.type === 'soul_forge')
            Object.assign(b, {
              recipeId: 'forge_soulsteel',
              input: { refined_essence: 1, steel: 2 },
            });
          if (b.type === 'infernal_generator') b.fuel = { refined_essence: 2 };
        }
      });
      ticks(working, 2);
      return working.powerOf(at(working, 103, 100).id);
    };
    expect(run5(4)).toBe(1000);
    expect(run5(5)).toBe(800);
  });

  test('poles of different kinds never link', () => {
    const simulation = sandbox();
    build(simulation, one('power_pole', 100, 100), one('infernal_pole', 103, 100));
    expect(simulation.powerLines).toEqual([]);
    build(simulation, one('infernal_pole', 106, 100));
    expect(simulation.powerLines).toEqual([expect.objectContaining({ kind: 'infernal' })]);
  });

  test('each generator takes its own fuel only, and all fuel is accounted for', () => {
    const fed = (type: 'generator' | 'infernal_generator', item: ItemId) => {
      const simulation = sandbox();
      build(simulation, one(type, 100, 100), ...line([95, 100], [99, 100]));
      const id = at(simulation, 99, 100).id;
      const loaded = editState(simulation, (state) => {
        for (const b of state.planets.home.buildings)
          if (b.id === id && b.type === 'conveyor') b.items = [{ item, pos: 0, from: 0 }];
      });
      ticks(loaded, 30);
      const generator = at(loaded, 100, 100);
      return 'fuel' in generator ? generator.fuel : null;
    };
    expect(fed('generator', 'coal')).toEqual({ coal: 1 });
    expect(fed('generator', 'refined_essence')).toEqual({});
    expect(fed('infernal_generator', 'refined_essence')).toEqual({ refined_essence: 1 });
    expect(fed('infernal_generator', 'coal')).toEqual({});

    const simulation = forge({ essence: 2, coal: 0 });
    const before = coreOf(simulation).stock.refined_essence ?? 0;
    run(simulation, { type: 'remove_building', id: at(simulation, 100, 104).id });
    expect(coreOf(simulation).stock.refined_essence).toBe(before + 2);
  });
});

describe('technologies', () => {
  test('Soul Forges get faster, and only Refined Essence lasts longer', () => {
    const work = (technologies: string[], recipeId: string) => {
      const simulation = forge({ technologies, recipeId });
      ticks(simulation, 2);
      return {
        done: machineAt(simulation, 100, 100).progress,
        coal: energyAt(simulation, 96, 100),
        essence: energyAt(simulation, 100, 104),
      };
    };
    const normal = work([], 'forge_soulsteel');
    expect(normal.done).toBe(1000);
    expect(work(['swifter_rites'], 'forge_soulsteel').done).toBe(1500);
    expect(work(['long_vigil'], 'forge_soulsteel').essence - normal.essence).toBe(7_200_000);
    expect(work(['slow_burning'], 'forge_soulsteel').essence).toBe(normal.essence);
    const coal = work([], 'refine_essence').coal;
    expect(work(['long_vigil'], 'refine_essence').coal).toBe(coal);
    expect(work(['slow_burning'], 'refine_essence').coal - coal).toBe(1_800_000);
  });
});

describe('mass graves', () => {
  const drill = (simulation: Simulation) => {
    const [site] = simulation.world.distantDeposits.soul_essence;
    if (!site) throw new Error('No grave');
    return { type: 'deep_extractor', x: site.x - 1, y: site.y - 1, rotation: 0 } as const;
  };

  test('open when stage 6 is complete, although the Deep Extractor is open before', () => {
    const stage = ENGINE_STAGES.findIndex(({ name }) => name === 'Resonance');
    const early = sandbox(stage);
    expect(early.checkPlacements([drill(early)])).toMatchObject({ reason: 'locked_deposit' });
    const later = sandbox(stage + 1);
    build(later, drill(later));
    expect(machineAt(later, drill(later).x, drill(later).y).recipeId).toBe('extract_soul_essence');
  });

  test('give Soul Essence, and nothing is lost on the way', () => {
    const simulation = sandbox();
    const { x, y } = drill(simulation);
    build(
      simulation,
      drill(simulation),
      one('generator', x - 4, y),
      one('power_pole', x - 1, y - 1),
    );
    const working = editState(simulation, (state) => {
      for (const b of state.planets.home.buildings)
        if (b.type === 'generator') b.fuel = { coal: 1 };
    });
    ticks(working, 200);
    expect(working.state.statistics.extracted.soul_essence).toBeGreaterThanOrEqual(2);
    expectAccountsToBalance(working, { ...PLENTY, coal: (PLENTY.coal ?? 0) + 1 });
  });
});
