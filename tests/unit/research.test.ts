import { describe, expect, test } from 'vitest';
import { LAB } from '../../src/data/buildings';
import { PARTS_PER_TILE } from '../../src/data/corruption';
import { GATE } from '../../src/data/journey';
import {
  beaconReach,
  corruptedPercent,
  demonReach,
  emptyPercent,
  gateCargo,
  isRecipeOpen,
  offeredTechnologies,
  orePercent,
} from '../../src/data/progression';
import { TECHNOLOGIES } from '../../src/data/technologies';
import { openSave } from '../../src/app/openSave';
import { frameOf, markerOf } from '../../src/game/look';
import { serializeSave } from '../../src/saves/saveGame';
import type { ItemCounts } from '../../src/shared/items';
import type { TechnologyId } from '../../src/shared/technology';
import { Simulation } from '../../src/simulation/simulation';
import {
  ALL_SEEN,
  at,
  build,
  coreOf,
  editState,
  hash,
  line,
  PLENTY,
  run,
  sandbox,
  SEED,
  ticks,
  type EditableState,
} from './factory';

const LABS = [100, 104, 108] as const;
/** More than any technology takes, but Labs hold only so much. */
const RECORDS: ItemCounts = { field_record: 2, deep_record: 2, bound_record: 2 };

const labAt = (simulation: Simulation, x: number) => {
  const lab = at(simulation, x, 100);
  if (lab.type !== 'research_lab') throw new Error('Not a Lab');
  return lab;
};
const statusOf = (simulation: Simulation, x: number = LABS[0]) => {
  const inspection = simulation.inspect(labAt(simulation, x).id);
  return inspection?.kind === 'lab' ? inspection.status : null;
};
const choose = (simulation: Simulation, technologyId: TechnologyId) =>
  run(simulation, { type: 'research', technologyId });

/** Labs beside a Generator, with nothing known. */
function withLabs(count = 1, edit: (state: EditableState) => void = () => undefined): Simulation {
  const simulation = sandbox();
  build(
    simulation,
    ...LABS.slice(0, count).map((x) => ({ type: 'research_lab', x, y: 100, rotation: 0 }) as const),
    { type: 'generator', x: 96, y: 100, rotation: 0 },
    { type: 'power_pole', x: 99, y: 99, rotation: 0 },
    { type: 'power_pole', x: 105, y: 99, rotation: 0 },
  );
  return editState(simulation, (state) => {
    state.technologies = [];
    for (const building of state.planets.home.buildings) {
      if (building.type === 'generator') building.fuel = { coal: 100 };
      if (building.type === 'research_lab') building.input = { ...RECORDS };
    }
    edit(state);
  });
}

/** All but so many sets of it are done. */
const nearly =
  (id: TechnologyId, left: number, after: TechnologyId[] = []) =>
  (state: EditableState) => {
    state.technologies = after;
    state.research = { chosen: id, done: { [id]: TECHNOLOGIES[id].cost.sets - left }, credit: 0 };
  };

describe('a Research Lab', () => {
  test('uses one set of records in the time that it takes, and no sooner', () => {
    const simulation = withLabs();
    expect(choose(simulation, 'sharper_drills')).toEqual({ ok: true });
    ticks(simulation, 1);
    expect(statusOf(simulation)).toBe('working');
    expect(labAt(simulation, 100).input).toEqual({ ...RECORDS, field_record: 1 });
    ticks(simulation, LAB.ticks - 1);
    expect(simulation.state.research.done).toEqual({});
    ticks(simulation, 1);
    expect(simulation.state.research.done).toEqual({ sharper_drills: 1 });
    expect(simulation.state.statistics.consumed).toMatchObject({ field_record: 1 });
  });

  test('says why it stands still', () => {
    const simulation = withLabs();
    expect(statusOf(simulation)).toBe('no_technology');
    choose(simulation, 'sharper_drills');
    ticks(simulation, 2 * LAB.ticks + 10);
    expect(statusOf(simulation)).toBe('no_records');
    const { id } = labAt(simulation, 100);
    expect(simulation.inspect(id)).toMatchObject({ missing: ['field_record'] });
    run(simulation, { type: 'set_enabled', id, enabled: false });
    expect(statusOf(simulation)).toBe('disabled');

    const dark = withLabs(1, (state) => {
      for (const b of state.planets.home.buildings) if (b.type === 'generator') b.fuel = {};
    });
    choose(dark, 'sharper_drills');
    ticks(dark, 5);
    expect(statusOf(dark)).toBe('no_power');
    const source = { itemMovement: () => [], powerOf: () => 0, isDelivering: () => false };
    expect(markerOf(labAt(dark, 100), source)).toBe('no-power');
    expect(frameOf(labAt(dark, 100), source, 0)).toBe('research_lab-still');
  });

  test('takes only the records that are asked for, and nothing without a choice', () => {
    const tiles = line([90, 101], [99, 101]);
    const fed = (chosen: TechnologyId | null) => {
      const simulation = withLabs(1, (state) => {
        state.technologies = ['storage'];
      });
      // Between the Lab and the Generator nothing else may stand.
      run(simulation, { type: 'remove_building', id: at(simulation, 96, 100).id });
      build(simulation, ...tiles);
      const ready = editState(simulation, (state) => {
        state.research.chosen = chosen;
        for (const b of state.planets.home.buildings) {
          if (b.type === 'research_lab') b.input = {};
          if (b.type === 'conveyor' && b.x === 99)
            b.items = [
              { item: 'field_record', pos: 200, from: 0 },
              { item: 'bound_record', pos: 100, from: 0 },
            ];
        }
      });
      ticks(ready, 60);
      return ready;
    };
    expect(labAt(fed(null), 100).input).toEqual({});
    const asked = fed('sharper_drills');
    expect(labAt(asked, 100)).toMatchObject({ work: { technology: 'sharper_drills' } });
    // The other one waits, and is not lost.
    const belt = at(asked, 99, 101);
    expect(belt.type === 'conveyor' && belt.items.map(({ item }) => item)).toEqual([
      'bound_record',
    ]);
    expect(asked.inspect(belt.id)).toMatchObject({ status: 'refused' });
  });

  test('loses nothing when it is demolished at work', () => {
    const simulation = withLabs();
    const before = coreOf(simulation).stock.field_record ?? 0;
    choose(simulation, 'sharper_drills');
    ticks(simulation, 50);
    expect(run(simulation, { type: 'remove_building', id: labAt(simulation, 100).id })).toEqual({
      ok: true,
    });
    expect(coreOf(simulation).stock.field_record).toBe(before + 2);
    expect(simulation.state.research.done).toEqual({});
  });
});

describe('research', () => {
  test('never uses more records than a technology takes, however many Labs there are', () => {
    const simulation = withLabs(3, nearly('sharper_drills', 2));
    ticks(simulation, 10);
    expect(LABS.map((x) => statusOf(simulation, x))).toEqual([
      'working',
      'working',
      'nothing_left',
    ]);
    const start = simulation.state.statistics.consumed.field_record ?? 0;
    ticks(simulation, LAB.ticks);
    expect(simulation.state.technologies).toEqual(['sharper_drills']);
    expect(simulation.state.research).toEqual({ chosen: null, done: {}, credit: 0 });
    expect(simulation.state.statistics.consumed.field_record).toBe(start + 2);
    expect(LABS.map((x) => statusOf(simulation, x))).toEqual(LABS.map(() => 'no_technology'));
  });

  test('keeps what was done when another technology is chosen, also the set in work', () => {
    const simulation = withLabs();
    choose(simulation, 'sharper_drills');
    ticks(simulation, 50);
    choose(simulation, 'hotter_fires');
    ticks(simulation, LAB.ticks - 49);
    expect(simulation.state.research).toMatchObject({
      chosen: 'hotter_fires',
      done: { sharper_drills: 1 },
    });
    ticks(simulation, LAB.ticks);
    expect(simulation.state.research.done).toEqual({ sharper_drills: 1, hotter_fires: 1 });
  });

  test('uses credit up first, also in a pause, and keeps the rest', () => {
    const paid = withLabs(1, (state) => {
      state.research.credit = 70;
    });
    choose(paid, 'sharper_drills');
    expect(paid.state.tick).toBe(sandbox().state.tick);
    expect(paid.state.technologies).toEqual(['sharper_drills']);
    expect(paid.state.research).toEqual({ chosen: null, done: {}, credit: 10 });
    choose(paid, 'hotter_fires');
    expect(paid.state.research).toEqual({
      chosen: 'hotter_fires',
      done: { hotter_fires: 10 },
      credit: 0,
    });
  });

  test('goes on in the same way after saving in the middle of a set', () => {
    const simulation = withLabs(2);
    choose(simulation, 'sharper_drills');
    ticks(simulation, 130);
    const loaded = openSave(serializeSave(simulation.state, 0));
    expect(loaded.state).toEqual(simulation.state);
    ticks(simulation, 200);
    ticks(loaded, 200);
    expect(hash(loaded)).toBe(hash(simulation));
  });

  test('accounts for every record', () => {
    const simulation = withLabs(3);
    const stock = coreOf(simulation).stock;
    const start: ItemCounts = { ...stock };
    choose(simulation, 'sharper_drills');
    const all = (sim: Simulation) =>
      (coreOf(sim).stock.field_record ?? 0) +
      LABS.reduce((sum, x) => {
        const { input, work } = labAt(sim, x);
        return sum + (input.field_record ?? 0) + (work ? 1 : 0);
      }, 0) +
      (sim.state.statistics.consumed.field_record ?? 0);
    for (let i = 0; i < 30; i++) {
      expect(all(simulation)).toBe((start.field_record ?? 0) + 6);
      ticks(simulation, 13);
    }
  });
});

describe('a save with impossible research counts as damaged', () => {
  const lab = (state: EditableState) => {
    const found = state.planets.home.buildings.find((b) => b.type === 'research_lab');
    if (found?.type !== 'research_lab') throw new Error('No Lab');
    return found;
  };
  test.each<[string, (state: EditableState) => void]>([
    [
      'chosen, but known',
      (s) =>
        Object.assign(s, {
          technologies: ['storage'],
          research: { chosen: 'storage', done: {}, credit: 0 },
        }),
    ],
    ['chosen before its predecessor', (s) => (s.research.chosen = 'cast_cogs')],
    ['known twice', (s) => (s.technologies = ['storage', 'storage'])],
    ['known, but of other rules', (s) => (s.technologies = ['wider_gate'])],
    ['finished, but not known', (s) => (s.research.done = { storage: 30 })],
    [
      'more in work than is left',
      (s) => {
        s.research.done = { storage: 29 };
        for (const b of s.planets.home.buildings)
          if (b.type === 'research_lab') b.work = { technology: 'storage', progress: 0 };
      },
    ],
    ['a set that is long done', (s) => (lab(s).work = { technology: 'storage', progress: 1e6 })],
    [
      'work on what is known',
      (s) => {
        s.technologies = ['storage'];
        lab(s).work = { technology: 'storage', progress: 0 };
      },
    ],
  ])('%s', (_, edit) => {
    const simulation = withLabs(2, edit);
    expect(() => openSave(serializeSave(simulation.state, 0))).toThrow(
      expect.objectContaining({ problem: 'damaged' }),
    );
  });

  test('but the one it was made from is good', () => {
    const { state } = withLabs(2);
    expect(openSave(serializeSave(state, 0)).state).toEqual(state);
  });
});

describe('what technologies change', () => {
  test('as their descriptions say', () => {
    const known = (...technologies: TechnologyId[]) => ({ technologies });
    expect(orePercent(known())).toBe(100);
    expect(orePercent(known('deeper_seams'))).toBe(125);
    expect(emptyPercent(known())).toBe(10);
    expect(emptyPercent(known('last_scrapings'))).toBe(20);
    expect(gateCargo(known())).toBe(GATE.cargo);
    expect(gateCargo(known('wider_gate'))).toBe(1500);
    expect(corruptedPercent(known())).toBe(150);
    expect(corruptedPercent(known('seasoned_iron'))).toBe(175);
    expect(demonReach(known('containment_order'))).toBe(20);
    expect(beaconReach(known('containment_order'))).toBe(15);
  });

  test('a recipe opens at the moment it is found out', () => {
    const simulation = withLabs(1, nearly('cast_cogs', 1, ['hotter_fires']));
    expect(isRecipeOpen('cast_cogs', simulation.progress)).toBe(false);
    ticks(simulation, LAB.ticks + 2);
    expect(isRecipeOpen('cast_cogs', simulation.progress)).toBe(true);
  });

  /** The iron field by the start: 39 tiles of 100 items. */
  const IRON = 105 * 256 + 130;
  const drilling = (technologies: TechnologyId[], taken: number) => {
    const begun = editState(
      new Simulation({ seed: SEED, map: 'square', rules: 'journey' }),
      (state) => {
        state.planets.home.seen = ALL_SEEN;
        for (const b of state.planets.home.buildings)
          if (b.type === 'core') b.stock = { ...PLENTY };
      },
    );
    build(
      begun,
      { type: 'extractor', x: 128, y: 109, rotation: 1 },
      ...line([129, 111], [129, 121]),
    );
    return editState(begun, (state) => {
      state.technologies = technologies;
      state.planets.home.taken = [[IRON, taken]];
    });
  };
  const oreIn = (simulation: Simulation, count: number) => {
    const before = simulation.state.statistics.extracted.iron_ore ?? 0;
    ticks(simulation, count);
    return (simulation.state.statistics.extracted.iron_ore ?? 0) - before;
  };

  test('Deeper Seams fills an exhausted field again, and it gives its full speed', () => {
    const fields = (simulation: Simulation) => simulation.planet('home')?.fields?.level(130, 109);
    const empty = drilling(['sharper_drills'], 3900);
    expect(fields(empty)).toMatchObject({ left: 0, holds: 3900 });
    const deeper = drilling(['sharper_drills', 'deeper_seams'], 3900);
    expect(fields(deeper)).toMatchObject({ left: 975, holds: 4875 });
    expect(oreIn(deeper, 1200)).toBeGreaterThan(8 * oreIn(empty, 1200));
  });

  test('learned during a game, Deeper Seams is seen by whoever draws the field', () => {
    const simulation = editState(drilling(['sharper_drills'], 3900), (state) => {
      state.research.credit = 80;
    });
    const planet = simulation.planet('home');
    const before = planet?.fields?.revision ?? 0;
    expect(planet?.fields?.isEmpty(130, 109)).toBe(true);
    choose(simulation, 'deeper_seams');
    expect(planet?.fields?.isEmpty(130, 109)).toBe(false);
    expect(planet?.fields?.revision).toBeGreaterThan(before);
  });

  test('Last Scrapings doubles what an exhausted field gives', () => {
    const slow = oreIn(drilling(['sharper_drills', 'deeper_seams'], 4875), 2400);
    const quick = oreIn(drilling(['sharper_drills', 'deeper_seams', 'last_scrapings'], 4875), 2400);
    expect(slow).toBeGreaterThan(3);
    expect(Math.abs(quick - 2 * slow)).toBeLessThanOrEqual(1);
  });

  test('corrupted ground makes Labs faster, and Seasoned Iron makes it do more', () => {
    const working = (technologies: TechnologyId[], corrupted: boolean) => {
      const simulation = withLabs(1, (state) => {
        state.technologies = technologies;
        state.research.chosen = 'sharper_drills';
        if (corrupted)
          state.planets.home.corruption = [{ x: 202, y: 202, reach: 9 * PARTS_PER_TILE }];
      });
      ticks(simulation, 11);
      return labAt(simulation, 100).work?.progress;
    };
    expect(working([], false)).toBe(10_000);
    expect(working([], true)).toBe(15_000);
    expect(working(['seasoned_iron'], true)).toBe(17_500);
    expect(working(['seasoned_iron'], false)).toBe(10_000);
  });

  test.each(['linked', 'journey'] as const)('each one of a %s game does something', (rules) => {
    for (const id of offeredTechnologies(rules)) {
      const told = ['name', 'description', 'branch', 'cost', 'after', 'rules'];
      const effects = Object.keys(TECHNOLOGIES[id]).filter((key) => !told.includes(key));
      expect(effects, id).toHaveLength(1);
    }
  });
});
