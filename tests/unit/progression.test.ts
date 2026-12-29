import { describe, expect, test } from 'vitest';
import { BUILDINGS } from '../../src/data/buildings';
import { ENGINE_STAGES } from '../../src/data/engine';
import { insightLeft, isBuildingOpen, isRecipeOpen } from '../../src/data/progression';
import { RECIPES } from '../../src/data/recipes';
import { TECHNOLOGIES } from '../../src/data/technologies';
import { BUILDABLE_TYPES } from '../../src/shared/building';
import { ITEM_IDS, itemEntries, type ItemId } from '../../src/shared/items';
import { TECHNOLOGY_IDS } from '../../src/shared/technology';
import {
  at,
  build,
  editState,
  engineOf,
  machine,
  machineAt,
  openGame,
  run,
  sandbox,
  SEED,
  ticks,
} from './factory';

const LAST = ENGINE_STAGES.length;
const none = (stage: number) => ({ stage, technologies: [], place: null });

describe('what is open', () => {
  test('follows the stages', () => {
    const open = (stage: number) =>
      BUILDABLE_TYPES.filter((type) => isBuildingOpen(type, none(stage)));
    expect(open(0)).toEqual(['conveyor', 'extractor', 'furnace']);
    expect(open(1)).toEqual(['conveyor', 'extractor', 'furnace', 'splitter', 'junction']);
    expect(open(2)).toEqual(expect.arrayContaining(['generator', 'power_pole', 'assembler']));
    expect(open(2)).not.toContain('arc_furnace');
    expect(open(3)).toContain('arc_furnace');
    expect(open(4)).toContain('deep_extractor');
    expect(open(LAST)).not.toContain('storage');
    expect(isBuildingOpen('storage', { stage: 1, technologies: ['storage'], place: null })).toBe(
      true,
    );
  });

  test('every stage can be reached without spending any Insight', () => {
    ENGINE_STAGES.forEach(({ demand }, stage) => {
      // Everything that can be made with what is open, starting from the ground.
      const makeable = new Set<ItemId>();
      for (let round = 0; round < 20; round++)
        for (const [id, recipe] of Object.entries(RECIPES)) {
          if (!isRecipeOpen(id, none(stage)) || !isBuildingOpen(recipe.machine, none(stage)))
            continue;
          const wanted = [
            ...itemEntries(recipe.inputs),
            ...itemEntries(BUILDINGS[recipe.machine].cost),
          ];
          if (recipe.machine !== 'extractor' && recipe.machine !== 'furnace')
            for (const type of recipe.power?.kind === 'infernal'
              ? (['infernal_generator', 'infernal_pole'] as const)
              : (['generator', 'power_pole'] as const)) {
              expect(isBuildingOpen(type, none(stage))).toBe(true);
              wanted.push(...itemEntries(BUILDINGS[type].cost));
            }
          // The starting stock pays for the first extractor and furnace.
          const start = ['extractor', 'furnace'].includes(recipe.machine);
          const missing = wanted.filter(
            ([item]) => !makeable.has(item) && !(start && BUILDINGS[recipe.machine].cost[item]),
          );
          if (missing.length === 0) makeable.add(recipe.output.item);
        }
      for (const [item] of itemEntries(demand))
        expect(makeable, `stage ${stage + 1}`).toContain(item);
    });
  });

  test('everything is opened exactly once', () => {
    const opened = [
      ...ENGINE_STAGES.map(({ opens }) => opens),
      ...TECHNOLOGY_IDS.map((id) => TECHNOLOGIES[id].opens),
    ];
    const buildings = opened.flatMap((what) => what?.buildings ?? []);
    expect([...buildings, 'conveyor', 'extractor', 'furnace'].sort()).toEqual(
      [...BUILDABLE_TYPES].sort(),
    );
    const recipes = opened.flatMap((what) => what?.recipes ?? []);
    expect(recipes).toEqual([
      'assemble_resonator',
      'extract_soul_essence',
      'forge_soulsteel',
      'forge_fettered_core',
      'awaken_iron',
      'cast_cogs',
    ]);
    for (const id of recipes) expect(RECIPES).toHaveProperty(id);
  });

  test('all Insight together buys all technologies, and nothing is left', () => {
    expect(insightLeft({ stage: LAST, technologies: [...TECHNOLOGY_IDS], place: null })).toBe(0);
    expect(insightLeft(none(LAST))).toBe(22);
    expect(insightLeft(none(0))).toBe(0);
  });
});

describe('in the game', () => {
  test('what is not open can neither be built nor chosen', () => {
    const young = sandbox(0);
    const placements = [{ type: 'splitter', x: 100, y: 100, rotation: 0 }] as const;
    expect(young.checkPlacements(placements)).toMatchObject({ reason: 'locked' });
    expect(run(young, { type: 'place_buildings', placements })).toMatchObject({ reason: 'locked' });
    build(young, { type: 'conveyor', x: 100, y: 100, rotation: 0 });

    const older = sandbox(2);
    build(older, machine('assembler', 100, 100));
    const { id } = at(older, 100, 100);
    for (const recipeId of ['assemble_resonator', 'cast_cogs'])
      expect(run(older, { type: 'set_recipe', id, recipeId })).toEqual({
        ok: false,
        reason: 'locked',
      });
    expect(run(older, { type: 'set_recipe', id, recipeId: 'assemble_cog' })).toEqual({ ok: true });
  });

  test('Insight buys each technology once', () => {
    const simulation = sandbox(2);
    const research = (technologyId: string) => run(simulation, { type: 'research', technologyId });
    const { technologies } = simulation.state;
    expect(technologies).toEqual(['storage']);
    expect(simulation.insight).toBe(1);
    expect(research('storage')).toEqual({ ok: false, reason: 'already_known' });
    expect(research('sharper_drills')).toEqual({ ok: false, reason: 'not_enough_insight' });
    expect(research('gold')).toEqual({ ok: false, reason: 'not_found' });
    expect(research('cast_cogs')).toEqual({ ok: true });
    expect(simulation.insight).toBe(0);
  });

  test('completing a stage opens the next buildings at once', () => {
    const simulation = editState(openGame(SEED), (state) => {
      for (const b of state.planets.home.buildings)
        if (b.type === 'engine') b.delivered = { iron_plate: 100 };
    });
    const splitter = [{ type: 'splitter', x: 100, y: 100, rotation: 0 }] as const;
    expect(simulation.checkPlacements(splitter)).toMatchObject({ reason: 'locked' });
    ticks(simulation, 1);
    expect(engineOf(simulation).stage).toBe(1);
    expect(simulation.checkPlacements(splitter)).toEqual({ ok: true });
  });
});

describe('technologies', () => {
  const crafts = (technologies: string[], type: 'furnace' | 'assembler', recipeId: string) => {
    let simulation = sandbox();
    build(simulation, machine(type, 100, 100, 0));
    build(simulation, { type: 'generator', x: 96, y: 100, rotation: 0 });
    build(simulation, { type: 'power_pole', x: 99, y: 99, rotation: 0 });
    simulation = editState(simulation, (state) => {
      state.technologies = technologies as typeof state.technologies;
      for (const b of state.planets.home.buildings) {
        if (b.type === type) Object.assign(b, { recipeId, input: { iron_ore: 9, iron_plate: 9 } });
        if (b.type === 'generator') b.fuel = { coal: 1 };
      }
    });
    let used = 0;
    while (Object.keys(machineAt(simulation, 100, 100).output).length === 0) {
      simulation.tick();
      used++;
    }
    return { ticks: used - 1, simulation };
  };

  test('speed up their machines by half, and no others', () => {
    expect(crafts([], 'furnace', 'smelt_iron_plate').ticks).toBe(40);
    expect(crafts(['hotter_fires'], 'furnace', 'smelt_iron_plate').ticks).toBe(27);
    expect(crafts(['tighter_gears'], 'furnace', 'smelt_iron_plate').ticks).toBe(40);
    expect(crafts(['tighter_gears'], 'assembler', 'assemble_cog').ticks).toBe(27);
  });

  test('coal burns longer', () => {
    const energy = (technologies: string[]) => {
      const { simulation } = crafts(technologies, 'assembler', 'assemble_cog');
      const generator = at(simulation, 96, 100);
      return generator.type === 'generator' ? generator.energy : 0;
    };
    expect(energy(['slow_burning']) - energy([])).toBe(1_800_000);
  });

  test('are all described, and give what they promise', () => {
    for (const id of TECHNOLOGY_IDS) expect(TECHNOLOGIES[id].description).not.toBe('');
    expect(isRecipeOpen('cast_cogs', none(LAST))).toBe(false);
    expect(isRecipeOpen('cast_cogs', { stage: 0, technologies: ['cast_cogs'], place: null })).toBe(
      true,
    );
  });
});

test('only the Deep Extractor reaches Crystal, and it reaches nothing else', () => {
  const simulation = sandbox();
  const [site] = simulation.world.distantDeposits.crystal;
  if (!site) throw new Error('No Crystal');
  const check = (type: 'extractor' | 'deep_extractor', x: number, y: number) =>
    simulation.checkPlacements([{ type, x, y, rotation: 0 }]);
  expect(check('extractor', site.x, site.y)).toMatchObject({ reason: 'needs_deposit' });
  expect(check('deep_extractor', 129, 107)).toMatchObject({ reason: 'needs_deposit' });
  expect(check('deep_extractor', site.x - 1, site.y - 1)).toEqual({ ok: true });
  build(simulation, { type: 'deep_extractor', x: site.x - 1, y: site.y - 1, rotation: 0 });
  expect(machineAt(simulation, site.x, site.y).recipeId).toBe('extract_crystal');
  expect(ITEM_IDS).toContain('crystal');
});
